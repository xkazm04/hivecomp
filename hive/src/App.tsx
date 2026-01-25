import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { useOnboardingStore, useUserStore } from '@/stores';
import { useDailyStatsManager } from '@/hooks/useDailyStatsManager';
import { FocusManagerProvider } from '@/hooks/useFocusManager';
import { UserTypeSelection } from '@/components/user-selection/UserTypeSelection';
import { OnboardingPage } from '@/routes/OnboardingPage';
import { DashboardPage } from '@/routes/DashboardPage';
import { DeveloperPage } from '@/routes/DeveloperPage';
import { MarketplacePage } from '@/routes/MarketplacePage';
import { PoolsPage } from '@/routes/PoolsPage';
import { ReputationPage } from '@/routes/ReputationPage';

// Route guard: Requires user type to be selected
function RequireUserType({ children }: { children: React.ReactNode }) {
  const hasSelectedType = useUserStore((s) => s.hasSelectedType);

  if (!hasSelectedType) {
    return <Navigate to="/select-type" replace />;
  }

  return <>{children}</>;
}

// Route guard: Requires onboarding to be complete (for workers)
function RequireWorkerOnboarding({ children }: { children: React.ReactNode }) {
  const userType = useUserStore((s) => s.userType);
  const isComplete = useOnboardingStore((s) => s.isComplete);

  // If not a worker, skip onboarding check
  if (userType !== 'worker') {
    return <>{children}</>;
  }

  if (!isComplete) {
    return <Navigate to="/onboarding" replace />;
  }

  return <>{children}</>;
}

// Route guard: Requires user to be a worker and not yet onboarded
function RequireWorkerNotOnboarded({ children }: { children: React.ReactNode }) {
  const userType = useUserStore((s) => s.userType);
  const isComplete = useOnboardingStore((s) => s.isComplete);

  // If not a worker, redirect to main
  if (userType !== 'worker') {
    return <Navigate to="/" replace />;
  }

  if (isComplete) {
    return <Navigate to="/" replace />;
  }

  return <>{children}</>;
}

// Main content router based on user type
function MainRouter() {
  const userType = useUserStore((s) => s.userType);

  if (userType === 'developer') {
    return <DeveloperPage />;
  }

  // Worker path
  return <DashboardPage />;
}

function App() {
  // Initialize daily stats manager for automatic midnight reset
  useDailyStatsManager();

  return (
    <FocusManagerProvider>
      <BrowserRouter>
        <Routes>
          {/* User type selection - first screen */}
          <Route path="/select-type" element={<UserTypeSelection />} />

          {/* Onboarding route - only for workers who haven't completed */}
          <Route
            path="/onboarding"
            element={
              <RequireUserType>
                <RequireWorkerNotOnboarded>
                  <OnboardingPage />
                </RequireWorkerNotOnboarded>
              </RequireUserType>
            }
          />

          {/* Main route - requires user type, workers need onboarding */}
          <Route
            path="/"
            element={
              <RequireUserType>
                <RequireWorkerOnboarding>
                  <MainRouter />
                </RequireWorkerOnboarding>
              </RequireUserType>
            }
          />

          {/* Marketplace route - accessible to both workers and developers */}
          <Route
            path="/marketplace"
            element={
              <RequireUserType>
                <RequireWorkerOnboarding>
                  <MarketplacePage />
                </RequireWorkerOnboarding>
              </RequireUserType>
            }
          />

          {/* Pools route - workers can browse, join, and manage pools */}
          <Route
            path="/pools"
            element={
              <RequireUserType>
                <RequireWorkerOnboarding>
                  <PoolsPage />
                </RequireWorkerOnboarding>
              </RequireUserType>
            }
          />

          {/* Reputation route - worker reputation, achievements, and public profile */}
          <Route
            path="/reputation"
            element={
              <RequireUserType>
                <RequireWorkerOnboarding>
                  <ReputationPage />
                </RequireWorkerOnboarding>
              </RequireUserType>
            }
          />

          {/* Redirect unknown routes */}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </FocusManagerProvider>
  );
}

export default App;
