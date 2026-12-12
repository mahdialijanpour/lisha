import { Checkout } from '../../main';
import { privateRobots } from '../../seo';
export const metadata = { title: 'تسویه‌حساب', robots: privateRobots };
export default function Page() {
  return <Checkout />;
}
