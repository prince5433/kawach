import React from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

const ProtectedRoute = ({ children }) => {
  const { user, loading } = useAuth();
  if (loading) return <p className="p-8 text-center text-cyan-500">Restoring session…</p>;
  return user ? children : <Navigate to="/login" />;
};

export default ProtectedRoute;
