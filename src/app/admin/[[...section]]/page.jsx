import { AdminPanel } from '../../../admin';
import { privateRobots } from '../../../seo';
export const metadata = { title: 'مدیریت فروشگاه', robots: privateRobots };
export default function Page() {
  return <AdminPanel />;
}
