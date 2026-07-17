import { AppProviders } from "@/app/AppProviders";
import { AppRouter } from "@/app/AppRouter";
import { RootErrorBoundary } from "@/app/RootErrorBoundary";

const App = () => (
  <RootErrorBoundary>
    <AppProviders>
      <AppRouter />
    </AppProviders>
  </RootErrorBoundary>
);

export default App;
