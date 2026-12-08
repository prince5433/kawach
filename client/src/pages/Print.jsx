import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { FaPrint } from 'react-icons/fa';
import axios from 'axios';
import toast from 'react-hot-toast';

const Print = () => {
  const navigate = useNavigate();
  const {fileId} = useParams();
  const containerRef = useRef(null);
  const [fileData, setFileData] = useState(null);
  const [loading, setLoading] = useState(true);
  const documentRequest = useRef(null);
  const documentUrl = useRef(null);
  const [errorMessage, setErrorMessage] = useState('');
  const [needsLogin, setNeedsLogin] = useState(false);

  useEffect(() => {
    // Check if fileId exists
    if (!fileId) {
      toast.error('No document selected');
      navigate('/dashboard');
      return;
    }

    // Disable right-click
    const handleContextMenu = (e) => {
      e.preventDefault();
      return false;
    };

    // Disable keyboard shortcuts and dev tools
    const handleKeyDown = (e) => {
      // Prevent Ctrl+Shift+I, Ctrl+Shift+J, Ctrl+Shift+C (Dev Tools)
      if ((e.ctrlKey && e.shiftKey && (e.key === 'I' || e.key === 'i' || e.key === 'J' || e.key === 'j' || e.key === 'C' || e.key === 'c')) ||
          // Prevent Ctrl+S, Ctrl+P, Ctrl+C, Ctrl+V
          (e.ctrlKey && (e.key === 's' || e.key === 'p' || e.key === 'c' || e.key === 'v')) ||
          // Prevent F12
          e.key === 'F12') {
        e.preventDefault();
        return false;
      }
    };

    let active = true;
    // Fetch document bytes once; never expose a reusable cloud URL.
    const fetchFile = async () => {
      try {
        console.log('Fetching file with ID:', fileId);
        if (!documentRequest.current) {
          documentRequest.current = axios.get(`/api/v1/print/${fileId}`, {
            responseType: 'blob',
            headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }
          });
        }
        const response = await documentRequest.current;
        if (!active) return;
        const url = URL.createObjectURL(response.data);
        documentUrl.current = url;
        setFileData({
          url,
          filename: decodeURIComponent(response.headers?.['x-document-name'] || 'Document'),
          mimetype: response.data.type,
        });
      } catch (error) {
        if (!active) return;
        const loginRequired = [400, 401].includes(error.response?.status);
        setNeedsLogin(loginRequired);
        const message = loginRequired
          ? 'Please sign in on this phone in this browser. Then ask the owner for a fresh QR code and scan it within 20 seconds.'
          : error.response?.status === 410
          ? 'This document has already been accessed or the QR code has expired. Ask the owner for a new upload.'
          : error.response?.status === 502
          ? 'The document could not be downloaded from storage. Please ask the owner to check Cloudinary access and upload it again.'
          : 'Unable to load the document. Please check your connection.';
        toast.error(message);
        setErrorMessage(message);
      } finally {
        if (active) setLoading(false);
      }
    };

    // Add event listeners
    document.addEventListener('contextmenu', handleContextMenu);
    document.addEventListener('keydown', handleKeyDown);
    
    // Disable drag and select
    const preventDefault = e => e.preventDefault();
    document.addEventListener('selectstart', preventDefault);
    document.addEventListener('dragstart', preventDefault);

    fetchFile();

    // Cleanup event listeners
    return () => {
      active = false;
      if (documentUrl.current) URL.revokeObjectURL(documentUrl.current);
      document.removeEventListener('contextmenu', handleContextMenu);
      document.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('selectstart', preventDefault);
      document.removeEventListener('dragstart', preventDefault);
    };
  }, [fileId, navigate]);

  const handlePrint = async () => {
    if (!fileData?.url) {
      toast.error('No document available to print');
      return;
    }

    try {
      if (fileData.mimetype === 'application/pdf') {
        // Open the already-loaded bytes as a top-level PDF. Mobile browsers may
        // show an "Open" placeholder for embedded PDFs and cannot print that frame.
        const viewer = window.open(fileData.url, '_blank');
        if (!viewer) toast.error('Please allow popups to open the PDF');
        else viewer.opener = null;
        // Keep this page and its blob alive so returning from the viewer can retry
        // without requesting the consumed one-time link again.
        return;
      }
      const printWindow = window.open('', '_blank');
      if (!printWindow) {
        toast.error('Please allow popups to print');
        return;
      }

      // Use React navigation after printing; a full page reload loses in-memory UI state.
      let finished = false;
      const finishPrint = () => {
        if (finished) return;
        finished = true;
        if (!printWindow.closed) printWindow.close();
        navigate('/dashboard');
      };
      printWindow.addEventListener('afterprint', finishPrint, { once: true });
      printWindow.document.title = 'Print Document';
      const style = printWindow.document.createElement('style');
      style.textContent = 'body { margin: 0; } img { max-width: 100%; height: auto; }';
      printWindow.document.head.appendChild(style);
      const image = printWindow.document.createElement('img');
      image.alt = 'Document';
      image.onload = () => {
        if (printWindow.closed) return;
        printWindow.focus();
        printWindow.print();
      };
      image.onerror = () => {
        printWindow.close();
        toast.error('Unable to load the document for printing');
      };
      image.src = fileData.url;
      printWindow.document.body.appendChild(image);
    } catch (error) {
      console.error('Print error:', error);
      toast.error('Error printing document');
    }
  };

  if (errorMessage) {
    return <main className="min-h-screen bg-black text-white p-8">
      <h1 className="text-2xl mb-4">{needsLogin ? 'Sign in to open this document' : 'Document unavailable'}</h1>
      <p role="alert">{errorMessage}</p>
      {needsLogin && <button onClick={() => navigate('/login')}
        className="mt-6 px-6 py-3 bg-cyan-600 rounded-lg">Sign in</button>}
    </main>;
  }

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="animate-spin rounded-full h-12 w-12 border-t-2 border-b-2 border-purple-500"></div>
      </div>
    );
  }

  return (
    <div className="relative min-h-screen bg-gradient-to-b from-[#0a0118] to-[#0c0118] text-white p-6">
      <div 
        ref={containerRef}
        className="max-w-2xl mx-auto mt-20 p-8 bg-[#1a1127] rounded-xl shadow-xl"
      >
        <h1 className="text-3xl font-bold mb-8 text-center bg-gradient-to-r from-blue-400 to-purple-500 bg-clip-text text-transparent">
          Print Document
        </h1>

        <div className="space-y-6">
          <div className="bg-[#251934] p-6 rounded-lg">
            <h2 className="text-xl font-semibold mb-4">Document Details</h2>
            <div className="bg-[#2a2235] p-4 rounded-md">
              <p className="text-gray-300 break-all">
                {fileData?.filename || 'Document not available'}
              </p>
            </div>
          </div>

          <button
            onClick={handlePrint}
            className="w-full py-4 px-6 bg-gradient-to-r from-cyan-400 to-purple-500 rounded-lg
                     hover:from-cyan-500 hover:to-purple-600 transition-all duration-300
                     flex items-center justify-center space-x-2 font-semibold"
          >
            <FaPrint className="text-xl" />
            <span>{fileData?.mimetype === 'application/pdf' ? 'Open PDF to Print' : 'Print Document'}</span>
          </button>

          {fileData?.mimetype === 'application/pdf' && (
            <p className="text-sm text-cyan-300 text-center">
              Open the PDF, then choose Print from the PDF viewer or its Share menu.
              On your phone, select a printer or Save as PDF. Keep this page open until you finish.
            </p>
          )}
          <p className="text-sm text-gray-400 text-center mt-4">
            This link has been consumed. You can print this loaded copy; reopening the link will be rejected.
          </p>
        </div>
      </div>
    </div>
  );
};

export default Print;
