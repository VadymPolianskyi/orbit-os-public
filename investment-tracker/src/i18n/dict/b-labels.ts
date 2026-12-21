import { defineDict } from '../lang';

// Display names for stored enum values (TransactionType, AssetClass). The stored values
// themselves never change; translate them only when shown, via utils/labels.ts.
export default defineDict(
  {
    'labels.type.Deposit': 'Deposit',
    'labels.type.Withdraw': 'Withdraw',
    'labels.type.Buy': 'Buy',
    'labels.type.Sell': 'Sell',
    'labels.type.Interest': 'Interest',
    'labels.type.Staking Reward': 'Staking Reward',
    'labels.type.Dividend': 'Dividend',
    'labels.type.Comission': 'Commission',
    'labels.type.Rebalance-In': 'Rebalance-In',
    'labels.type.Rebalance-Out': 'Rebalance-Out',
    'labels.class.Crypto': 'Crypto',
    'labels.class.Stock': 'Stock',
    'labels.class.Cash': 'Cash',
    'labels.class.Metals': 'Metals',
    'labels.class.Land': 'Land',
    'labels.class.UA': 'UA',
    'labels.class.Debt': 'Debt',
  },
  {
    'labels.type.Deposit': 'Depósito',
    'labels.type.Withdraw': 'Saque',
    'labels.type.Buy': 'Compra',
    'labels.type.Sell': 'Venda',
    'labels.type.Interest': 'Juros',
    'labels.type.Staking Reward': 'Recompensa de staking',
    'labels.type.Dividend': 'Dividendo',
    'labels.type.Comission': 'Comissão',
    'labels.type.Rebalance-In': 'Transferência (entrada)',
    'labels.type.Rebalance-Out': 'Transferência (saída)',
    'labels.class.Crypto': 'Cripto',
    'labels.class.Stock': 'Ações',
    'labels.class.Cash': 'Caixa',
    'labels.class.Metals': 'Metais',
    'labels.class.Land': 'Terreno',
    'labels.class.UA': 'UA',
    'labels.class.Debt': 'Dívidas',
  },
);
