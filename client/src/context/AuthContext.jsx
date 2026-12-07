import { createContext, useContext, useState, useEffect } from 'react';
import axios from 'axios';

const AuthContext = createContext();

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [fileId, setFileId] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    const token = localStorage.getItem('token');
    if (!token) {
      setLoading(false);
      return;
    }
    axios.get('/api/v1/auth/me', { headers: { Authorization: `Bearer ${token}` } })
      .then(({ data }) => {
        if (active && localStorage.getItem('token') === token) setUser(data.user);
      })
      .catch(error => {
        if (active && localStorage.getItem('token') === token
            && [400, 401].includes(error.response?.status)) {
          localStorage.removeItem('token');
          setUser(null);
        }
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  const login = (userData, token) => {
    setUser(userData);
    localStorage.setItem('token', token);  // Save token to localStorage after getting from server
    setLoading(false);
  };
  
  const setFile = (id) => { 
    setFileId(id);
  }

  const logout = () => {
    setUser(null);
    setFileId(null);
    localStorage.removeItem('token');  // Remove token on logout
  };

  return (
    <AuthContext.Provider value={{ user, loading, login, logout, setFile, fileId }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);
