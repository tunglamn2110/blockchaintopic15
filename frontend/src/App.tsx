import { Routes, Route, Navigate } from 'react-router-dom';
import { useEffect } from 'react';
import { useAppStore } from '@/stores/appStore';
import Layout from '@/components/Layout';
import LoginPage from '@/pages/LoginPage';
import DashboardPage from '@/pages/DashboardPage';
import CreateRidePage from '@/pages/CreateRidePage';
import RideDetailPage from '@/pages/RideDetailPage';
import ExplorerPage from '@/pages/ExplorerPage';
import AdminPage from '@/pages/AdminPage';
import DriverDashboardPage from '@/pages/DriverDashboardPage';
import DriverProfilePage from '@/pages/DriverProfilePage';
import VehicleRegistrationPage from '@/pages/VehicleRegistrationPage';

function ProtectedRoute({ children, requiredRole }: { children: React.ReactNode; requiredRole?: string }) {
  const { userState } = useAppStore();

  if (!userState.user) {
    return <Navigate to="/login" replace />;
  }

  if (requiredRole && userState.user?.role !== requiredRole) {
    return <Navigate to="/" replace />;
  }

  return <>{children}</>;
}

export default function App() {
  const { userState, restoreWallet } = useAppStore();

  // Restore wallet connection on app load
  useEffect(() => {
    restoreWallet();
  }, []);

  // Don't auto-login - user must login manually
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />

      <Route path="/" element={
        <ProtectedRoute>
          <Layout />
        </ProtectedRoute>
      }>
        <Route index element={
          userState.user?.role === 'driver'
            ? <DriverDashboardPage />
            : <DashboardPage />
        } />
        <Route path="create-ride" element={<CreateRidePage />} />
        <Route path="ride/:rideId" element={<RideDetailPage />} />
        <Route path="explorer" element={<ExplorerPage />} />
        <Route path="admin" element={
          <ProtectedRoute requiredRole="admin">
            <AdminPage />
          </ProtectedRoute>
        } />
        <Route path="driver" element={<DriverDashboardPage />} />
        <Route path="driver/profile" element={<DriverProfilePage />} />
        <Route path="register-vehicle" element={<VehicleRegistrationPage />} />
      </Route>
    </Routes>
  );
}
