import { Cart } from '../../main';
import { privateRobots } from '../../seo';
export const metadata = { title: 'سبد خرید', robots: privateRobots };
export default function Page() {
  return <Cart />;
}
