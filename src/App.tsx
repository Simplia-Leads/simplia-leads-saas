import { AppProviders } from "@/app/AppProviders";
import { AppRouter } from "@/app/AppRouter";
import { RootErrorBoundary } from "@/app/RootErrorBoundary";
import { APP_ENVIRONMENT } from "@/lib/appEnvironment";
import { EnvironmentBanner } from "@/shared/ui/EnvironmentBanner";

const App = () => (
  <RootErrorBoundary>
    <EnvironmentBanner environment={APP_ENVIRONMENT} />
    <AppProviders>
      <AppRouter />
    </AppProviders>
  </RootErrorBoundary>
);

export default App;
