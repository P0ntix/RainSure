#[cfg(test)]
mod tests {
    use soroban_sdk::{
        testutils::{Address as _, Ledger, LedgerInfo},
        token::{self, StellarAssetClient},
        Address, Env,
    };

    use crate::{PoolState, RainSureContract, RainSureContractClient};

    const PREMIUM_AMOUNT: i128 = 50_000_000;
    const FEE_RATE_BPS: i128 = 300;
    const SEASON_START: u64 = 1_699_999_000;
    const SEASON_END: u64 = 1_700_100_000;
    const INITIAL_FARMER_FUNDS: i128 = 500_000_000;

    #[allow(clippy::type_complexity)]
    fn setup() -> (
        Env,
        Address,
        Address,
        Address,
        Address,
        Address,
        Address,
        Address,
        Address,
    ) {
        let env = Env::default();
        env.mock_all_auths();

        env.ledger().set(LedgerInfo {
            timestamp: 1_700_000_000,
            protocol_version: 23,
            sequence_number: 100,
            network_id: Default::default(),
            base_reserve: 10,
            min_temp_entry_ttl: 10,
            min_persistent_entry_ttl: 10,
            max_entry_ttl: 3_110_400,
        });

        let admin = Address::generate(&env);
        let oracle = Address::generate(&env);
        let platform_wallet = Address::generate(&env);
        let farmer1 = Address::generate(&env);
        let farmer2 = Address::generate(&env);
        let farmer3 = Address::generate(&env);

        let contract_id = env.register(RainSureContract, ());
        let token_contract = env.register_stellar_asset_contract_v2(admin.clone());
        let token_address = token_contract.address();
        let asset_client = StellarAssetClient::new(&env, &token_address);

        asset_client.mint(&farmer1, &INITIAL_FARMER_FUNDS);
        asset_client.mint(&farmer2, &INITIAL_FARMER_FUNDS);
        asset_client.mint(&farmer3, &INITIAL_FARMER_FUNDS);

        (
            env,
            contract_id,
            token_address,
            admin,
            oracle,
            platform_wallet,
            farmer1,
            farmer2,
            farmer3,
        )
    }

    // Test 1 (Happy path): end-to-end MVP flow succeeds.
    #[test]
    fn test_happy_path_full_mvp_flow() {
        let (
            env,
            contract_id,
            token_address,
            admin,
            oracle,
            platform_wallet,
            farmer1,
            farmer2,
            farmer3,
        ) = setup();

        let client = RainSureContractClient::new(&env, &contract_id);
        let token_client = token::Client::new(&env, &token_address);

        client.init(
            &admin,
            &oracle,
            &platform_wallet,
            &token_address,
            &PREMIUM_AMOUNT,
            &FEE_RATE_BPS,
            &SEASON_START,
            &SEASON_END,
        );

        let farmer1_before = token_client.balance(&farmer1);
        let farmer2_before = token_client.balance(&farmer2);
        let farmer3_before = token_client.balance(&farmer3);

        client.enroll(&farmer1);
        client.enroll(&farmer2);
        client.enroll(&farmer3);

        assert_eq!(token_client.balance(&farmer1), farmer1_before - PREMIUM_AMOUNT);
        assert_eq!(token_client.balance(&farmer2), farmer2_before - PREMIUM_AMOUNT);
        assert_eq!(token_client.balance(&farmer3), farmer3_before - PREMIUM_AMOUNT);
        assert_eq!(token_client.balance(&platform_wallet), 4_500_000);
        assert_eq!(token_client.balance(&contract_id), 145_500_000);

        client.trigger_drought(&oracle);

        // Gross share: 48_500_000. Payout fee: 1_455_000. Net: 47_045_000.
        assert_eq!(token_client.balance(&farmer1), farmer1_before - 2_955_000);
        assert_eq!(token_client.balance(&farmer2), farmer2_before - 2_955_000);
        assert_eq!(token_client.balance(&farmer3), farmer3_before - 2_955_000);
        assert_eq!(token_client.balance(&platform_wallet), 8_865_000);
        assert_eq!(token_client.balance(&contract_id), 0);

        let state: PoolState = client.get_pool_state();
        assert!(state.is_triggered);
        assert!(!state.is_active);
    }

    // Test 2 (Edge case): unauthorized oracle trigger fails.
    #[test]
    #[should_panic(expected = "Error(Contract, #6)")]
    fn test_unauthorized_oracle_trigger() {
        let (
            env,
            contract_id,
            token_address,
            admin,
            oracle,
            platform_wallet,
            _farmer1,
            _farmer2,
            _farmer3,
        ) = setup();

        let client = RainSureContractClient::new(&env, &contract_id);
        let bad_actor = Address::generate(&env);

        client.init(
            &admin,
            &oracle,
            &platform_wallet,
            &token_address,
            &PREMIUM_AMOUNT,
            &FEE_RATE_BPS,
            &SEASON_START,
            &SEASON_END,
        );

        client.trigger_drought(&bad_actor);
    }

    // Test 3 (State verification): storage is correct after enrollment.
    #[test]
    fn test_state_verification_post_enrollment() {
        let (
            env,
            contract_id,
            token_address,
            admin,
            oracle,
            platform_wallet,
            farmer1,
            _farmer2,
            _farmer3,
        ) = setup();

        let client = RainSureContractClient::new(&env, &contract_id);

        client.init(
            &admin,
            &oracle,
            &platform_wallet,
            &token_address,
            &PREMIUM_AMOUNT,
            &FEE_RATE_BPS,
            &SEASON_START,
            &SEASON_END,
        );

        client.enroll(&farmer1);

        let state: PoolState = client.get_pool_state();
        assert_eq!(state.farmer_count, 1);
        assert!(state.is_active);
        assert!(!state.is_triggered);
        assert!(client.is_farmer_enrolled(&farmer1));
        assert!(!client.is_farmer_enrolled(&Address::generate(&env)));
    }

    #[test]
    #[should_panic(expected = "Error(Contract, #3)")]
    fn test_duplicate_enrollment() {
        let (
            env,
            contract_id,
            token_address,
            admin,
            oracle,
            platform_wallet,
            farmer1,
            _farmer2,
            _farmer3,
        ) = setup();

        let client = RainSureContractClient::new(&env, &contract_id);

        client.init(
            &admin,
            &oracle,
            &platform_wallet,
            &token_address,
            &PREMIUM_AMOUNT,
            &FEE_RATE_BPS,
            &SEASON_START,
            &SEASON_END,
        );

        client.enroll(&farmer1);
        let state: PoolState = client.get_pool_state();
        assert_eq!(state.farmer_count, 1);

        client.enroll(&farmer1);
    }

    #[test]
    #[should_panic(expected = "Error(Contract, #2)")]
    fn test_pool_closure_enroll_after_trigger() {
        let (
            env,
            contract_id,
            token_address,
            admin,
            oracle,
            platform_wallet,
            farmer1,
            farmer2,
            _farmer3,
        ) = setup();

        let client = RainSureContractClient::new(&env, &contract_id);

        client.init(
            &admin,
            &oracle,
            &platform_wallet,
            &token_address,
            &PREMIUM_AMOUNT,
            &FEE_RATE_BPS,
            &SEASON_START,
            &SEASON_END,
        );

        client.enroll(&farmer1);
        client.trigger_drought(&oracle);
        client.enroll(&farmer2);
    }
}
