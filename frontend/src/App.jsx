import React, { Suspense, lazy } from "react";
import { BrowserRouter as Router, Routes, Route, Navigate } from "react-router-dom";
import Game from "./components/Game"; 

const AdminPage = lazy(() => import("./components/AdminPage"));

export default function App() {
  return (
    <Router>
      <Routes>
    
        <Route path="/" element={<Game />} />
        <Route path="/admin" element={<Suspense fallback={null}><AdminPage /></Suspense>} />
        
   
        <Route path="*" element={<Navigate to="/" />} />
      </Routes>
    </Router>
  );
}