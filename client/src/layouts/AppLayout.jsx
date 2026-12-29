import { Outlet } from 'react-router';
import { AuthGuard } from '@/components/auth/AuthGuard';

export default function AppLayout() {
  return (
    <AuthGuard>
      <Outlet />
    </AuthGuard>
  );
}
