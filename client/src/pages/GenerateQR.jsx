import { useState, useEffect, useRef, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { FaLock, FaArrowLeft, FaQrcode } from 'react-icons/fa';
import { useAuth } from '../context/AuthContext';
import Animate from '../components/Animate';
import axios from 'axios';
import { toast } from 'react-hot-toast';

const GenerateQR = () => {
  const navigate = useNavigate();
  const { fileId, logout } = useAuth();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [qrGenerated, setQrGenerated] = useState(false);
  const [qrCode, setQrCode] = useState(null);
  const [documentInfo, setDocumentInfo] = useState(null);
  const [timeLeft, setTimeLeft] = useState(20);
  const [expiresAt, setExpiresAt] = useState(null);
  const [expired, setExpired] = useState(false);
  const expirationHandled = useRef(false);
  const accessHandled = useRef(false);
  const [accessed, setAccessed] = useState(false);

  const handleAccessed = useCallback((cleanup = true) => {
    if (accessHandled.current) return;
    accessHandled.current = true;
    expirationHandled.current = true;
    setAccessed(true);
    setExpired(false);
    setQrCode(null);
    setQrGenerated(false);
    setDocumentInfo(null);
    setTimeLeft(0);
    setExpiresAt(null);
    setError(null);
    if (cleanup) {
      axios.delete(`/api/v1/file/delete/${fileId}`, {
        timeout: 15000,
        headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }
      }).catch(err => {
        if (err.response?.status !== 404) setError('Document accessed. File cleanup could not be confirmed; please retry deletion.');
      });
    }
  }, [fileId]);

  useEffect(() => {
    if (!expiresAt || !fileId) return;
    let active = true;
    let checking = false;
    const controller = new AbortController();
    const checkStatus = async () => {
      if (checking) return;
      checking = true;
      try {
        const { data } = await axios.get(`/api/v1/file/status/${fileId}`, {
          signal: controller.signal,
          timeout: 3000,
          headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }
        });
        if (active && data.status === 'accessed') handleAccessed();
      } catch { /* Temporary status failures must not extend the local expiry. */ }
      finally { checking = false; }
    };
    const timer = setInterval(checkStatus, 750);
    document.addEventListener('visibilitychange', checkStatus);
    return () => {
      active = false;
      controller.abort();
      clearInterval(timer);
      document.removeEventListener('visibilitychange', checkStatus);
    };
  }, [expiresAt, fileId, handleAccessed]);

  useEffect(() => {
    if (!expiresAt || !fileId) return;
    const update = () => {
      const remaining = Math.max(0, Math.ceil((expiresAt - Date.now()) / 1000));
      setTimeLeft(remaining);
      if (remaining > 0 || expirationHandled.current) return;
      expirationHandled.current = true;
      // Hide first. Cloud deletion must never control whether an expired QR is visible.
      setQrCode(null);
      setQrGenerated(false);
      setDocumentInfo(null);
      setExpired(true);
      setExpiresAt(null);
      axios.delete(`/api/v1/file/delete/${fileId}`, {
        timeout: 15000,
        headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }
      }).then(response => {
        if (response?.data?.accessed) handleAccessed(false);
        else toast.success('QR expired and file deleted');
      })
        .catch(() => {
          setError('QR expired. File cleanup failed; please retry deletion.');
          toast.error('QR expired, but file cleanup could not be confirmed');
        });
    };
    update();
    const timer = setInterval(update, 200);
    // Recalculate after a background tab is restored instead of counting timer ticks.
    document.addEventListener('visibilitychange', update);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', update);
    };
  }, [expiresAt, fileId, handleAccessed]);

  const retryCleanup = async () => {
    setLoading(true);
    try {
      await axios.delete(`/api/v1/file/delete/${fileId}`, {
        timeout: 15000,
        headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }
      });
      setError(null);
      toast.success('File deleted');
    } catch (err) {
      if (err.response?.status === 404) setError(null);
      else setError('Unable to confirm file deletion; retry shortly.');
    } finally { setLoading(false); }
  };

  const generateQRCode = async () => {
    try {
      setLoading(true);
      setError(null);

      if (!fileId) {
        setError('No file selected. Please upload a file first.');
        return;
      }

      // Clear previous QR code while loading
      if (qrGenerated) {
        setQrCode(null);
      }
      //  // Simulate API delay
      //  await new Promise(resolve => setTimeout(resolve, 7000));  

      // Include request time so network latency cannot extend the displayed lifetime.
      const requestStarted = Date.now();
      const res = await axios.get(`/api/v1/file/qrcode/${fileId}`, {
        headers: {
          'Authorization': `Bearer ${localStorage.getItem('token')}`
        }
      });

      if (!res.data.success) {
        throw new Error(res.data.message);
      }

      const { qrCode, printUrl, fileName, uploadDate, expiresAt: serverExpiry, serverTime } = res.data;
      const remaining = new Date(serverExpiry).getTime() - new Date(serverTime).getTime();
      if (!Number.isFinite(remaining) || remaining <= 0) {
        setExpired(true);
        return;
      }
      
      // Set the new QR code
      setQrCode(qrCode);
      setDocumentInfo({
        name: fileName,
        // Keep the link visible when a running older backend omits printUrl.
        printUrl: printUrl || `${window.location.origin}/print/${encodeURIComponent(fileId)}`,
        uploadDate: new Date(uploadDate).toLocaleDateString(),
        status: 'Active'
      });
      setQrGenerated(true);
      
      // Start the timer
      expirationHandled.current = false;
      setTimeLeft(Math.ceil(remaining / 1000));
      setExpiresAt(requestStarted + remaining);

    } catch (error) {
      setError(error.response?.data?.message || 'Failed to generate QR code');
      if (error.response?.data?.status === 'accessed') handleAccessed(false);
      else if (error.response?.status === 410) setExpired(true);
      console.error('QR Generation Error:', error);
      if (error.response?.status === 401) {
        logout();
        navigate('/');
      } else {
        setError(error.response?.data?.message || 'Failed to generate QR code. Please try again.');
        toast.error('Failed to generate QR code');
      }
    } finally {
      setLoading(false);   // after qr code is generated set loading false
    }
  };



  return (
    <div className="relative min-h-screen overflow-hidden bg-gradient-to-b from-[#0a0118] to-[#0c0118] text-white">
      <Animate />
      
      {/* Navigation Bar */}
      <nav className="relative z-10 bg-gray-900/50 backdrop-blur-xl border-b border-gray-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center">
              <FaLock className="h-8 w-8 text-cyan-500" />
              <span className="ml-2 text-xl font-bold">Kawach</span>
            </div>
            <button
              onClick={() => navigate('/dashboard')}
              className="flex items-center space-x-2 px-4 py-2 rounded-lg bg-gray-800 hover:bg-gray-700 transition-colors"
            >
              <FaArrowLeft />
              <span>Back to Dashboard</span>
            </button>
          </div>
        </div>
      </nav>

      {/* Main Content */}
      <div className="max-w-4xl mx-auto px-4 py-8 overflow-hidden">
        {error && <p role="alert" className="text-red-400 mt-4">{error}</p>}
        {(expired || accessed) && error && <button onClick={retryCleanup} disabled={loading}
          className="mt-4 px-4 py-2 bg-gray-800 rounded-lg">Retry file deletion</button>}
        {/* QR Code Section */}
        <div className="mt-8">
          {qrGenerated && timeLeft > 0 ? (
            <div className="space-y-8">
              {/* QR Code Display */}
              <div className="relative">
                <div className="absolute inset-0 bg-gradient-to-r from-cyan-500/20 to-purple-500/20 blur-3xl"></div>
                <div className="relative bg-gray-900/70 backdrop-blur-xl rounded-2xl p-8 border border-gray-800">
                  <div className="flex flex-col md:flex-row items-center justify-between space-y-6 md:space-y-0 md:space-x-8">
                    {/* QR Code */}
                    <div className="relative group">
                      <div className="absolute -inset-1 bg-gradient-to-r from-cyan-500 to-purple-500 rounded-lg blur opacity-40 group-hover:opacity-75 transition duration-1000"></div>
                      <div className="relative p-1 bg-black rounded-lg">
                        <div className="bg-gradient-to-r from-cyan-500/10 to-purple-500/10 rounded-lg p-4">
                          <img 
                            src={qrCode} 
                            alt="QR Code" 
                            className="w-64 h-64 rounded-lg shadow-2xl transform transition-transform duration-500 group-hover:scale-105"
                          />
                        </div>
                      </div>
                    </div>

                    {/* Document Info & Timer */}
                    <div className="flex-1 space-y-6">
                      <div>
                        <h3 className="text-xl font-semibold mb-2 bg-gradient-to-r from-cyan-400 to-purple-400 bg-clip-text text-transparent">
                          Document Details
                        </h3>
                        <div className="space-y-2 text-gray-300">
                          <p><span className="text-gray-400">Name:</span> {documentInfo?.name}</p>
                          <p><span className="text-gray-400">Upload Date:</span> {documentInfo?.uploadDate}</p>
                          <p><span className="text-gray-400">Status:</span> 
                            <span className="ml-2 inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-green-500/10 text-green-400">
                              {documentInfo?.status}
                            </span>
                          </p>
                        </div>
                      </div>

                      {/* Timer Display */}
                      <div>
                        <h3 className="text-xl font-semibold mb-2 bg-gradient-to-r from-cyan-400 to-purple-400 bg-clip-text text-transparent">
                          Time Remaining
                        </h3>
                        <div className="flex items-center space-x-4">
                          <div className="w-full bg-gray-800 rounded-full h-4 overflow-hidden">
                            <div 
                              className="h-full bg-gradient-to-r from-cyan-500 to-purple-500 transition-all duration-1000"
                              style={{ width: `${(timeLeft / 20) * 100}%` }}
                            ></div>
                          </div>
                          <span className="text-lg font-mono text-cyan-400 min-w-[4rem]">
                            {timeLeft}s
                          </span>
                        </div>
                      </div>

                      <p className="text-sm text-gray-400 mt-4">
                        This QR code will expire in {timeLeft} seconds. Please scan it before it expires.
                      </p>
                      {documentInfo?.printUrl && (
                        <a href={documentInfo.printUrl} target="_blank" rel="noopener noreferrer"
                          className="inline-block px-5 py-3 bg-cyan-600 hover:bg-cyan-500 rounded-lg font-semibold">
                          Open print page
                        </a>
                      )}
                    </div>
                  </div>
                </div>
              </div>

            </div>
          ) : (
            <div className="text-center py-12">
              <div className="animate-bounce mb-4">
                <FaQrcode className="text-6xl text-cyan-500 mx-auto" />
              </div>
              <h2 className="text-2xl font-bold mb-4 bg-gradient-to-r from-cyan-400 to-purple-400 bg-clip-text text-transparent">
                {accessed ? 'Document accessed' : expired ? 'QR Code Expired' : 'Ready to Generate QR Code'}
              </h2>
              <p className="text-gray-400 mb-8">
                {accessed ? 'This QR has been used and cannot be opened again. Upload a new copy to share again.' : expired ? 'The 20-second access window has ended. Upload a new document to share again.' : 'Click the button below to generate a secure QR code for your document'}
              </p>
              <button
                onClick={generateQRCode}
                disabled={loading || expired || accessed}
                className="px-8 py-4 bg-gradient-to-r from-cyan-500 to-purple-500 rounded-lg
                         hover:from-cyan-600 hover:to-purple-600 transition-all duration-300
                         flex items-center justify-center space-x-2 font-semibold mx-auto"
              >
                <FaQrcode className="text-xl" />
                <span>{loading ? 'Loading…' : accessed ? 'Accessed' : expired ? 'Expired' : 'Generate QR Code'}</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default GenerateQR;
