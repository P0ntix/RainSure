#![no_std]

use soroban_sdk::{
    contract, contracterror, contractimpl, contracttype, token, Address, Env, Vec,
};

/// Cap of 50 XLM per farmer (7 decimals in stroops).
const MAX_PAYOUT_PER_FARMER: i128 = 500_000_000;

/// Storage keys for the RainSure pool.
#[derive(Clone)]
#[contracttype]
pub enum DataKey {
    /// Cooperative leader address.
    Admin,
    /// Oracle allowed to confirm drought.
    Oracle,
    /// Wallet that receives platform fees.
    PlatformFeeWallet,
    /// Token contract address (native XLM SAC on testnet).
    Token,
    /// Fixed premium amount in stroops.
    PremiumAmount,
    /// Fee in basis points (bps).
    FeeRateBps,
    /// Season start timestamp.
    SeasonStart,
    /// Season end timestamp.
    SeasonEnd,
    /// Whether enrollments are still accepted.
    IsActive,
    /// Whether drought was already triggered.
    IsTriggered,
    /// Number of enrolled farmers.
    FarmerCount,
    /// Ordered list of enrolled farmer addresses.
    Farmers,
    /// Per-farmer enrollment marker.
    HasPaid(Address),
}

/// Read model for dashboard + integrations.
#[derive(Clone, Debug, Eq, PartialEq)]
#[contracttype]
pub struct PoolState {
    pub is_active: bool,
    pub is_triggered: bool,
    pub farmer_count: u32,
    pub pool_balance: i128,
    pub premium_amount: i128,
    pub fee_rate_bps: i128,
    pub max_payout_per_farmer: i128,
    pub estimated_gross_share: i128,
    pub estimated_net_share: i128,
    pub season_start: u64,
    pub season_end: u64,
}

/// Contract-level business errors.
#[derive(Copy, Clone, Debug, Eq, PartialEq)]
#[repr(u32)]
#[contracterror]
pub enum Error {
    /// Init called more than once.
    NotAuthorized = 1,
    /// Pool is closed or already paid out.
    PoolInactive = 2,
    /// Farmer attempted duplicate enrollment.
    AlreadyEnrolled = 3,
    /// Enrollment attempted outside season window.
    SeasonNotOpen = 4,
    /// Drought trigger attempted after payout.
    AlreadyTriggered = 5,
    /// Caller is not the configured oracle.
    OracleOnly = 6,
    /// Premium amount must be > 0.
    InvalidPremium = 7,
    /// Trigger requires at least one enrolled farmer.
    NotEnoughFarmers = 8,
}

#[contract]
pub struct RainSureContract;

#[contractimpl]
impl RainSureContract {
    /// Initializes RainSure pool configuration.
    ///
    /// Can only be called once.
    #[allow(clippy::too_many_arguments)]
    pub fn init(
        env: Env,
        admin: Address,
        oracle: Address,
        platform_fee_wallet: Address,
        token: Address,
        premium_amount: i128,
        fee_rate_bps: i128,
        season_start: u64,
        season_end: u64,
    ) -> Result<(), Error> {
        // Prevent re-initialization so pool parameters cannot be silently replaced.
        if env.storage().persistent().has(&DataKey::Admin) {
            return Err(Error::NotAuthorized);
        }
        // Premium must be positive to avoid zero-value enrollments.
        if premium_amount <= 0 {
            return Err(Error::InvalidPremium);
        }

        admin.require_auth();

        env.storage().persistent().set(&DataKey::Admin, &admin);
        env.storage().persistent().set(&DataKey::Oracle, &oracle);
        env.storage()
            .persistent()
            .set(&DataKey::PlatformFeeWallet, &platform_fee_wallet);
        env.storage().persistent().set(&DataKey::Token, &token);
        env.storage()
            .persistent()
            .set(&DataKey::PremiumAmount, &premium_amount);
        env.storage()
            .persistent()
            .set(&DataKey::FeeRateBps, &fee_rate_bps);
        env.storage()
            .persistent()
            .set(&DataKey::SeasonStart, &season_start);
        env.storage().persistent().set(&DataKey::SeasonEnd, &season_end);
        env.storage().persistent().set(&DataKey::IsActive, &true);
        env.storage().persistent().set(&DataKey::IsTriggered, &false);
        env.storage().persistent().set(&DataKey::FarmerCount, &0u32);
        env.storage()
            .persistent()
            .set(&DataKey::Farmers, &Vec::<Address>::new(&env));

        Ok(())
    }

    /// Enrolls one farmer by collecting premium and forwarding fee.
    pub fn enroll(env: Env, farmer: Address) -> Result<(), Error> {
        farmer.require_auth();

        // Enrollments only work while the pool is active.
        if !pool_is_active(&env) {
            return Err(Error::PoolInactive);
        }

        let now = env.ledger().timestamp();
        let season_start: u64 = read_required(&env, &DataKey::SeasonStart);
        let season_end: u64 = read_required(&env, &DataKey::SeasonEnd);
        // Enforce the configured season window.
        if now < season_start || now > season_end {
            return Err(Error::SeasonNotOpen);
        }

        if farmer_is_enrolled(&env, &farmer) {
            return Err(Error::AlreadyEnrolled);
        }

        let premium_amount: i128 = read_required(&env, &DataKey::PremiumAmount);
        let fee_rate_bps: i128 = read_required(&env, &DataKey::FeeRateBps);
        let premium_fee = premium_amount * fee_rate_bps / 10_000;

        let token_address: Address = read_required(&env, &DataKey::Token);
        let platform_fee_wallet: Address = read_required(&env, &DataKey::PlatformFeeWallet);
        let contract_address = env.current_contract_address();
        let token_client = token::Client::new(&env, &token_address);

        // Farmer pays full premium into the contract.
        token_client.transfer(&farmer, &contract_address, &premium_amount);
        // Contract forwards fee to platform wallet.
        if premium_fee > 0 {
            token_client.transfer(&contract_address, &platform_fee_wallet, &premium_fee);
        }

        let mut farmers: Vec<Address> = env
            .storage()
            .persistent()
            .get(&DataKey::Farmers)
            .unwrap_or(Vec::new(&env));
        farmers.push_back(farmer.clone());
        env.storage().persistent().set(&DataKey::Farmers, &farmers);
        env.storage()
            .persistent()
            .set(&DataKey::HasPaid(farmer), &true);

        let farmer_count: u32 = read_required(&env, &DataKey::FarmerCount);
        env.storage()
            .persistent()
            .set(&DataKey::FarmerCount, &(farmer_count + 1));

        Ok(())
    }

    /// Oracle confirms drought and executes payout loop.
    ///
    /// Payout share is capped to 50 XLM per farmer.
    /// Platform also collects payout fee per farmer.
    pub fn trigger_drought(env: Env, caller: Address) -> Result<(), Error> {
        let oracle: Address = read_required(&env, &DataKey::Oracle);
        // Restrict payout trigger to the configured oracle identity.
        if caller != oracle {
            return Err(Error::OracleOnly);
        }
        caller.require_auth();

        if !pool_is_active(&env) {
            return Err(Error::PoolInactive);
        }
        if pool_is_triggered(&env) {
            return Err(Error::AlreadyTriggered);
        }

        let farmers: Vec<Address> = env
            .storage()
            .persistent()
            .get(&DataKey::Farmers)
            .unwrap_or(Vec::new(&env));
        let farmer_count = farmers.len();
        if farmer_count == 0 {
            return Err(Error::NotEnoughFarmers);
        }

        let token_address: Address = read_required(&env, &DataKey::Token);
        let platform_fee_wallet: Address = read_required(&env, &DataKey::PlatformFeeWallet);
        let fee_rate_bps: i128 = read_required(&env, &DataKey::FeeRateBps);

        let contract_address = env.current_contract_address();
        let token_client = token::Client::new(&env, &token_address);
        let pool_balance = token_client.balance(&contract_address);

        // Compute per-farmer gross share from real contract balance.
        let mut gross_share = pool_balance / i128::from(farmer_count);
        // Apply payout cap so the pool remains bounded by product rules.
        if gross_share > MAX_PAYOUT_PER_FARMER {
            gross_share = MAX_PAYOUT_PER_FARMER;
        }
        let payout_fee = gross_share * fee_rate_bps / 10_000;
        let net_share = gross_share - payout_fee;

        for farmer in farmers.iter() {
            if net_share > 0 {
                token_client.transfer(&contract_address, &farmer, &net_share);
            }
            if payout_fee > 0 {
                token_client.transfer(&contract_address, &platform_fee_wallet, &payout_fee);
            }
        }

        env.storage().persistent().set(&DataKey::IsTriggered, &true);
        env.storage().persistent().set(&DataKey::IsActive, &false);

        Ok(())
    }

    /// Returns current pool state snapshot.
    pub fn get_pool_state(env: Env) -> PoolState {
        // Before init, return a safe empty state instead of trapping.
        let is_initialized = env.storage().persistent().has(&DataKey::Admin);
        if !is_initialized {
            return PoolState {
                is_active: false,
                is_triggered: false,
                farmer_count: 0,
                pool_balance: 0,
                premium_amount: 0,
                fee_rate_bps: 0,
                max_payout_per_farmer: MAX_PAYOUT_PER_FARMER,
                estimated_gross_share: 0,
                estimated_net_share: 0,
                season_start: 0,
                season_end: 0,
            };
        }

        let contract_address = env.current_contract_address();
        let pool_balance = if env.storage().persistent().has(&DataKey::Token) {
            let token_address: Address = read_required(&env, &DataKey::Token);
            let token_client = token::Client::new(&env, &token_address);
            // Snapshot current on-chain pool balance for UI/reporting.
            token_client.balance(&contract_address)
        } else {
            0
        };
        let farmer_count: u32 = env
            .storage()
            .persistent()
            .get(&DataKey::FarmerCount)
            .unwrap_or(0u32);
        let fee_rate_bps: i128 = env
            .storage()
            .persistent()
            .get(&DataKey::FeeRateBps)
            .unwrap_or(0i128);

        let mut estimated_gross_share = 0i128;
        let mut estimated_net_share = 0i128;
        if farmer_count > 0 {
            estimated_gross_share = pool_balance / i128::from(farmer_count);
            if estimated_gross_share > MAX_PAYOUT_PER_FARMER {
                estimated_gross_share = MAX_PAYOUT_PER_FARMER;
            }
            estimated_net_share =
                estimated_gross_share - (estimated_gross_share * fee_rate_bps / 10_000);
        }

        PoolState {
            is_active: pool_is_active(&env),
            is_triggered: pool_is_triggered(&env),
            farmer_count,
            pool_balance,
            premium_amount: env
                .storage()
                .persistent()
                .get(&DataKey::PremiumAmount)
                .unwrap_or(0i128),
            fee_rate_bps,
            max_payout_per_farmer: MAX_PAYOUT_PER_FARMER,
            estimated_gross_share,
            estimated_net_share,
            season_start: env
                .storage()
                .persistent()
                .get(&DataKey::SeasonStart)
                .unwrap_or(0u64),
            season_end: env
                .storage()
                .persistent()
                .get(&DataKey::SeasonEnd)
                .unwrap_or(0u64),
        }
    }

    /// Returns all enrolled farmers.
    pub fn get_farmers(env: Env) -> Vec<Address> {
        env.storage()
            .persistent()
            .get::<DataKey, Vec<Address>>(&DataKey::Farmers)
            .unwrap_or(Vec::new(&env))
    }

    /// Returns whether an address is already enrolled.
    pub fn is_farmer_enrolled(env: Env, farmer: Address) -> bool {
        farmer_is_enrolled(&env, &farmer)
    }
}

fn farmer_is_enrolled(env: &Env, farmer: &Address) -> bool {
    env.storage()
        .persistent()
        .get::<DataKey, bool>(&DataKey::HasPaid(farmer.clone()))
        .unwrap_or(false)
}

fn pool_is_active(env: &Env) -> bool {
    env.storage()
        .persistent()
        .get::<DataKey, bool>(&DataKey::IsActive)
        .unwrap_or(false)
}

fn pool_is_triggered(env: &Env) -> bool {
    env.storage()
        .persistent()
        .get::<DataKey, bool>(&DataKey::IsTriggered)
        .unwrap_or(false)
}

fn read_required<T>(env: &Env, key: &DataKey) -> T
where
    T: soroban_sdk::TryFromVal<Env, soroban_sdk::Val>,
{
    env.storage()
        .persistent()
        .get::<DataKey, T>(key)
        .expect("missing required state")
}

#[cfg(test)]
mod test;
