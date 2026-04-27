#![no_std]

use soroban_sdk::{contract, contracterror, contractimpl, contracttype, token, Address, Env, Vec};

const MAX_PAYOUT_PER_FARMER: i128 = 500_000_000; // 50 USDC in stroops

#[derive(Clone)]
#[contracttype]
pub enum DataKey {
    Admin,
    Oracle,
    PlatformFeeWallet,
    Token,
    PremiumAmount,
    FeeRateBps,
    SeasonStart,
    SeasonEnd,
    IsActive,
    IsTriggered,
    FarmerCount,
    Farmers,
    HasPaid(Address),
}

#[derive(Clone)]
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

#[derive(Copy, Clone, Eq, PartialEq)]
#[repr(u32)]
#[contracterror]
pub enum Error {
    NotAuthorized = 1,
    PoolInactive = 2,
    AlreadyEnrolled = 3,
    SeasonNotOpen = 4,
    AlreadyTriggered = 5,
    OracleOnly = 6,
    InvalidPremium = 7,
    NotEnoughFarmers = 8,
}

#[contract]
pub struct RainSureContract;

#[contractimpl]
impl RainSureContract {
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
        if env.storage().persistent().has(&DataKey::Admin) {
            return Err(Error::NotAuthorized);
        }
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

    pub fn enroll(env: Env, farmer: Address) -> Result<(), Error> {
        farmer.require_auth();

        if !is_active(&env) {
            return Err(Error::PoolInactive);
        }

        let now = env.ledger().timestamp();
        let season_start = read_required::<u64>(&env, &DataKey::SeasonStart);
        let season_end = read_required::<u64>(&env, &DataKey::SeasonEnd);
        if now < season_start || now > season_end {
            return Err(Error::SeasonNotOpen);
        }

        if is_enrolled(&env, &farmer) {
            return Err(Error::AlreadyEnrolled);
        }

        let premium_amount = read_required::<i128>(&env, &DataKey::PremiumAmount);
        let fee_rate_bps = read_required::<i128>(&env, &DataKey::FeeRateBps);
        let fee = premium_amount * fee_rate_bps / 10_000;

        let token_address = read_required::<Address>(&env, &DataKey::Token);
        let platform_fee_wallet = read_required::<Address>(&env, &DataKey::PlatformFeeWallet);
        let contract_address = env.current_contract_address();
        let token_client = token::Client::new(&env, &token_address);

        token_client.transfer(&farmer, &contract_address, &premium_amount);
        if fee > 0 {
            token_client.transfer(&contract_address, &platform_fee_wallet, &fee);
        }

        let mut farmers = env
            .storage()
            .persistent()
            .get::<DataKey, Vec<Address>>(&DataKey::Farmers)
            .unwrap_or(Vec::new(&env));
        farmers.push_back(farmer.clone());
        env.storage().persistent().set(&DataKey::Farmers, &farmers);
        env.storage()
            .persistent()
            .set(&DataKey::HasPaid(farmer), &true);

        let farmer_count = read_required::<u32>(&env, &DataKey::FarmerCount) + 1;
        env.storage()
            .persistent()
            .set(&DataKey::FarmerCount, &farmer_count);

        Ok(())
    }

    pub fn trigger_drought(env: Env, caller: Address) -> Result<(), Error> {
        let oracle = read_required::<Address>(&env, &DataKey::Oracle);
        if caller != oracle {
            return Err(Error::OracleOnly);
        }
        caller.require_auth();

        if !is_active(&env) {
            return Err(Error::PoolInactive);
        }

        if is_triggered(&env) {
            return Err(Error::AlreadyTriggered);
        }

        let farmers = env
            .storage()
            .persistent()
            .get::<DataKey, Vec<Address>>(&DataKey::Farmers)
            .unwrap_or(Vec::new(&env));
        let farmer_count = farmers.len();
        if farmer_count == 0 {
            return Err(Error::NotEnoughFarmers);
        }

        let token_address = read_required::<Address>(&env, &DataKey::Token);
        let platform_fee_wallet = read_required::<Address>(&env, &DataKey::PlatformFeeWallet);
        let fee_rate_bps = read_required::<i128>(&env, &DataKey::FeeRateBps);
        let contract_address = env.current_contract_address();
        let token_client = token::Client::new(&env, &token_address);
        let pool_balance = token_client.balance(&contract_address);
        let mut gross_share = pool_balance / i128::from(farmer_count);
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

    pub fn get_pool_state(env: Env) -> PoolState {
        let token_address = read_required::<Address>(&env, &DataKey::Token);
        let token_client = token::Client::new(&env, &token_address);
        let contract_address = env.current_contract_address();
        let pool_balance = token_client.balance(&contract_address);
        let farmer_count = read_required::<u32>(&env, &DataKey::FarmerCount);
        let fee_rate_bps = read_required::<i128>(&env, &DataKey::FeeRateBps);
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
            is_active: is_active(&env),
            is_triggered: is_triggered(&env),
            farmer_count,
            pool_balance,
            premium_amount: read_required::<i128>(&env, &DataKey::PremiumAmount),
            fee_rate_bps,
            max_payout_per_farmer: MAX_PAYOUT_PER_FARMER,
            estimated_gross_share,
            estimated_net_share,
            season_start: read_required::<u64>(&env, &DataKey::SeasonStart),
            season_end: read_required::<u64>(&env, &DataKey::SeasonEnd),
        }
    }

    pub fn get_farmers(env: Env) -> Vec<Address> {
        env.storage()
            .persistent()
            .get::<DataKey, Vec<Address>>(&DataKey::Farmers)
            .unwrap_or(Vec::new(&env))
    }

    pub fn is_farmer_enrolled(env: Env, farmer: Address) -> bool {
        is_enrolled(&env, &farmer)
    }
}

fn is_enrolled(env: &Env, farmer: &Address) -> bool {
    env.storage()
        .persistent()
        .get::<DataKey, bool>(&DataKey::HasPaid(farmer.clone()))
        .unwrap_or(false)
}

fn is_active(env: &Env) -> bool {
    env.storage()
        .persistent()
        .get::<DataKey, bool>(&DataKey::IsActive)
        .unwrap_or(false)
}

fn is_triggered(env: &Env) -> bool {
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
