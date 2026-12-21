import type { Vehicle } from '../../types';
import { useFipe } from '../../hooks/useFipe';

/** FIPE × the state's rate. null without a FIPE quote or IPVA settings, or once sold. */
export function useIpvaEstimate(vehicle: Vehicle): number | null {
  const { quote } = useFipe(vehicle);
  if (vehicle.sold || !vehicle.ipva || !quote) return null;
  return Math.round(quote.value * vehicle.ipva.rate);
}
