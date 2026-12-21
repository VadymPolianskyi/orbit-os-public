/** Gastos avulsos by payment method — shared by the summary cards and PaymentMethodChart. */
export function paymentMethodColors(isDark: boolean) {
  return {
    cash: isDark ? '#34d399' : '#10b981',
    card: isDark ? '#a78bfa' : '#8b5cf6',
    installments: isDark ? '#f472b6' : '#db2777',
  };
}

/** Dictionary keys of each payment method's name: render with t(). */
export const PAYMENT_METHOD_LABEL = {
  cash: 'insights.pm.cash',
  card: 'insights.pm.card',
  installments: 'insights.pm.installments',
} as const;
