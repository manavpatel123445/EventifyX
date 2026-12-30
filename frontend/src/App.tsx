import { lazy, Suspense } from "react";
import { Provider } from "react-redux";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import store from "./app/store";
import EventDetail from "./pages/EventDetail";
import Events from "./pages/Events";
import Home from "./pages/Home";
import Saved from "./pages/Saved";
import Layout, { ScrollToTop } from "./ui/Layout";
import Guard from "./ui/Guard";

const page = <M extends Record<string, unknown>>(load: () => Promise<M>, name: keyof M & string) => lazy(async () => ({ default: (await load())[name] as React.ComponentType }));
const account = () => import("./pages/Account");
const host = () => import("./pages/Host");
const small = () => import("./pages/Small");
const admin = () => import("./office/Admin");
const office = () => import("./office/Host");

const Checkout = lazy(() => import("./pages/Checkout"));
const Done = lazy(() => import("./pages/Done"));
const MyTickets = lazy(() => import("./pages/MyTickets"));
const Door = lazy(() => import("./office/Door"));
const Payments = lazy(() => import("./office/Payments"));
const [Login, Register, Forgot, Reset, Profile] = ["Login", "Register", "Forgot", "Reset", "Profile"].map((n) => page(account, n as "Login"));
const [CreateEvent, MyRequests, BecomeHost] = ["CreateEvent", "MyRequests", "BecomeHost"].map((n) => page(host, n as "CreateEvent"));
const [Contact, Photos, NotFound, Stopped] = ["Contact", "Photos", "NotFound", "Stopped"].map((n) => page(small, n as "Contact"));
const [AdminOffice, AdminHome, AdminRequests, AdminEvents, AdminUsers, AdminCategories, AdminRevenue] = ["AdminOffice", "AdminHome", "AdminRequests", "AdminEvents", "AdminUsers", "AdminCategories", "AdminRevenue"].map((n) => page(admin, n as "AdminHome"));
const [HostOffice, HostHome, HostEvents, HostSales] = ["HostOffice", "HostHome", "HostEvents", "HostSales"].map((n) => page(office, n as "HostHome"));

export default function App() {
  return (
    <Provider store={store}>
      <BrowserRouter>
        <ScrollToTop />
        <Suspense fallback={<div className="min-h-svh" role="status" aria-label="Loading" />}>
          <Routes>
            <Route element={<Layout />}>
              <Route index element={<Home />} />
              <Route path="events" element={<Events />} />
              <Route path="events/:id" element={<EventDetail />} />
              <Route path="saved" element={<Saved />} />
              <Route path="checkout" element={<Checkout />} />
              <Route path="checkout-success" element={<Done />} />
              <Route path="checkout-cancel" element={<Stopped />} />
              <Route path="my-tickets" element={<MyTickets />} />
              <Route path="login" element={<Login />} />
              <Route path="register" element={<Register />} />
              <Route path="forgot-password" element={<Forgot />} />
              <Route path="reset-password/:token" element={<Reset />} />
              <Route path="profile" element={<Guard><Profile /></Guard>} />
              <Route path="create-event" element={<Guard><CreateEvent /></Guard>} />
              <Route path="my-events" element={<Guard><MyRequests /></Guard>} />
              <Route path="request-manager-role" element={<Guard><BecomeHost /></Guard>} />
              <Route path="contact" element={<Contact />} />
              <Route path="photos" element={<Photos />} />

              <Route path="manager" element={<Guard only={["event_manager", "admin"]}><HostOffice /></Guard>}>
                <Route index element={<HostHome />} />
                <Route path="eventlist" element={<HostEvents />} />
                <Route path="door/:id" element={<Door />} />
                <Route path="sale-revenue" element={<HostSales />} />
                <Route path="payments" element={<Payments />} />
                <Route path="profile" element={<Navigate to="/profile" replace />} />
              </Route>
              <Route path="admin" element={<Guard only={["admin"]}><AdminOffice /></Guard>}>
                <Route index element={<AdminHome />} />
                <Route path="requests" element={<AdminRequests />} />
                <Route path="events" element={<AdminEvents />} />
                <Route path="users" element={<AdminUsers />} />
                <Route path="categories" element={<AdminCategories />} />
                <Route path="revenue" element={<AdminRevenue />} />
                <Route path="payments" element={<Payments />} />
                <Route path="profile" element={<Navigate to="/profile" replace />} />
              </Route>

              {/* Old addresses of this website */}
              <Route path="ForgotPassword" element={<Navigate to="/forgot-password" replace />} />
              <Route path="myEventRequests" element={<Navigate to="/my-events" replace />} />
              <Route path="*" element={<NotFound />} />
            </Route>
          </Routes>
        </Suspense>
      </BrowserRouter>
    </Provider>
  );
}
