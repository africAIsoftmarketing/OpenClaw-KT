import "@/App.css";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { Toaster } from "@/components/ui/sonner";
import { auth } from "@/lib/api";
import Login from "@/pages/Login";
import Layout from "@/components/Layout";
import Dashboard from "@/pages/Dashboard";
import Config from "@/pages/Config";
import Logs from "@/pages/Logs";
import Models from "@/pages/Models";
import Signals from "@/pages/Signals";
import Backtest from "@/pages/Backtest";
import Scanner from "@/pages/Scanner";
import Trading from "@/pages/Trading";
import Alerts from "@/pages/Alerts";

function RequireAuth({ children }) {
  return auth.getToken() ? children : <Navigate to="/login" replace />;
}

function App() {
  return (
    <div className="App min-h-screen bg-[#08090C] text-zinc-100 font-sans">
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route
            path="/"
            element={
              <RequireAuth>
                <Layout />
              </RequireAuth>
            }
          >
            <Route index element={<Dashboard />} />
            <Route path="scanner" element={<Scanner />} />
            <Route path="trading" element={<Trading />} />
            <Route path="signals" element={<Signals />} />
            <Route path="alerts" element={<Alerts />} />
            <Route path="backtest" element={<Backtest />} />
            <Route path="logs" element={<Logs />} />
            <Route path="models" element={<Models />} />
            <Route path="config" element={<Config />} />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
      <Toaster theme="dark" position="bottom-right" />
    </div>
  );
}

export default App;
