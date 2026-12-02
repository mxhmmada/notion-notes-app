import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import NotFound from "@/pages/NotFound";
import { Route, Switch } from "wouter";
import ErrorBoundary from "./components/ErrorBoundary";
import { ThemeProvider } from "./contexts/ThemeContext";
import DashboardLayout from "./components/DashboardLayout";
import { SidebarProvider } from "@/components/ui/sidebar";
import { lazy, Suspense } from "react";

const Editor = lazy(() => import("./pages/Editor"));
const Trash = lazy(() => import("./pages/Trash"));

function Router() {
  return (
    <Switch>
      <Route path="/" nest>
        <DashboardLayout>
          <Route path="/page/:pageId" component={Editor} />
          <Route path="/trash" component={Trash} />
          <Route path="/" component={Editor} />
        </DashboardLayout>
      </Route>
      <Route path={"/404"} component={NotFound} />
      <Route component={NotFound} />
    </Switch>
  );
}

function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider defaultTheme="light" switchable>
        <SidebarProvider>
          <TooltipProvider>
            <Toaster />
            <Suspense
              fallback={
                <div className="flex min-h-svh items-center justify-center text-sm text-muted-foreground">
                  Loading workspace…
                </div>
              }
            >
              <Router />
            </Suspense>
          </TooltipProvider>
        </SidebarProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}

export default App;
