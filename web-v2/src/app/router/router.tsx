import { createBrowserRouter } from "react-router-dom";

import { RouteErrorBoundary } from "@/app/router/RouteErrorBoundary";
import { AppShell } from "@/components/layout/AppShell";
import { AccountRoute } from "@/routes/account/AccountRoute";
import { FestivalRoute } from "@/routes/festival/FestivalRoute";
import { HomeRoute } from "@/routes/home/HomeRoute";
import { ReviewRoute } from "@/routes/review/ReviewRoute";
import { SubmissionsRoute } from "@/routes/submissions/SubmissionsRoute";

export const router = createBrowserRouter([
  {
    path: "/",
    element: <AppShell />,
    errorElement: <RouteErrorBoundary />,
    children: [
      {
        index: true,
        element: <HomeRoute />,
      },
      {
        path: "f/:festivalSlugOrId",
        element: <FestivalRoute />,
      },
      {
        path: "account",
        element: <AccountRoute />,
      },
      {
        path: "submissions",
        element: <SubmissionsRoute />,
      },
      {
        path: "review",
        element: <ReviewRoute />,
      },
    ],
  },
]);
