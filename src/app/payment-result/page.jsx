import { PaymentResult } from '../../commerce-ui';
import { privateRobots } from '../../seo';
export const metadata = { title: 'وضعیت پرداخت', robots: privateRobots };
export default function Page() {
  return <PaymentResult />;
}
