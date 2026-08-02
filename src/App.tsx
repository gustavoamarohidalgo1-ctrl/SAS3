import WorkspaceApp from "./features/workspace/WorkspaceApp";
import { AppRouter } from "./app/router";

export default function App() {
  return (
    <AppRouter>
      <WorkspaceApp />
    </AppRouter>
  );
}
