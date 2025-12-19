import { ConnectButton } from '@rainbow-me/rainbowkit';
import '@rainbow-me/rainbowkit/styles.css';
import React, { useEffect, useState } from "react";
import { getContractReadOnly, getContractWithSigner } from "./components/useContract";
import "./App.css";
import { useAccount } from 'wagmi';
import { useFhevm, useEncrypt, useDecrypt } from '../fhevm-sdk/src';

interface TransactionData {
  id: string;
  name: string;
  encryptedValueHandle: string;
  publicValue1: number;
  publicValue2: number;
  description: string;
  creator: string;
  timestamp: number;
  isVerified: boolean;
  decryptedValue: number;
  riskScore: number;
  status: string;
  encryptedValue?: any;
}

const App: React.FC = () => {
  const { address, isConnected } = useAccount();
  const [loading, setLoading] = useState(true);
  const [transactions, setTransactions] = useState<TransactionData[]>([]);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [creatingTransaction, setCreatingTransaction] = useState(false);
  const [transactionStatus, setTransactionStatus] = useState<{ visible: boolean; status: "pending" | "success" | "error"; message: string; }>({ 
    visible: false, 
    status: "pending", 
    message: "" 
  });
  const [newTransactionData, setNewTransactionData] = useState({ 
    name: "", 
    encryptedValue: "", 
    publicValue1: "", 
    description: "" 
  });
  const [selectedTransaction, setSelectedTransaction] = useState<TransactionData | null>(null);
  const [isDecrypting, setIsDecrypting] = useState(false);
  const [contractAddress, setContractAddress] = useState("");
  const [fhevmInitializing, setFhevmInitializing] = useState(false);
  const [showConnectPrompt, setShowConnectPrompt] = useState(false);
  const [activeTab, setActiveTab] = useState("dashboard");
  const [searchTerm, setSearchTerm] = useState("");
  const [timeFilter, setTimeFilter] = useState("all");
  const [statistics, setStatistics] = useState({
    total: 0,
    highRisk: 0,
    verified: 0,
    pending: 0
  });

  const { initialize, isInitialized } = useFhevm();
  const { encrypt, isEncrypting } = useEncrypt();
  const { verifyDecryption, isDecrypting: fheIsDecrypting } = useDecrypt();

  useEffect(() => {
    const initFhevm = async () => {
      if (!isConnected) return;
      if (isInitialized) return;
      if (fhevmInitializing) return;
      
      try {
        setFhevmInitializing(true);
        await initialize();
      } catch (error) {
        console.error('FHEVM init failed:', error);
        setTransactionStatus({ 
          visible: true, 
          status: "error", 
          message: "FHEVM initialization failed" 
        });
        setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      } finally {
        setFhevmInitializing(false);
      }
    };

    initFhevm();
  }, [isConnected, isInitialized, initialize, fhevmInitializing]);

  useEffect(() => {
    const loadData = async () => {
      try {
        await loadTransactions();
        if (isConnected) {
          const contract = await getContractReadOnly();
          if (contract) setContractAddress(await contract.getAddress());
        }
      } catch (error) {
        console.error('Load failed:', error);
      } finally {
        setLoading(false);
      }
    };

    loadData();
  }, [isConnected]);

  const loadTransactions = async () => {
    setIsRefreshing(true);
    try {
      const contract = await getContractReadOnly();
      if (!contract) {
        setTransactions([]);
        return;
      }
      
      const businessIds = await contract.getAllBusinessIds();
      const transactionList: TransactionData[] = [];
      
      for (const businessId of businessIds) {
        try {
          const businessData = await contract.getBusinessData(businessId);
          const riskScore = calculateRiskScore(
            Number(businessData.publicValue1) || 0,
            Number(businessData.publicValue2) || 0
          );
          
          transactionList.push({
            id: businessId,
            name: businessData.name,
            encryptedValueHandle: businessId,
            publicValue1: Number(businessData.publicValue1) || 0,
            publicValue2: Number(businessData.publicValue2) || 0,
            description: businessData.description,
            creator: businessData.creator,
            timestamp: Number(businessData.timestamp),
            isVerified: businessData.isVerified,
            decryptedValue: Number(businessData.decryptedValue) || 0,
            riskScore: riskScore,
            status: riskScore > 70 ? "High Risk" : riskScore > 30 ? "Medium" : "Low Risk"
          });
        } catch (e) {
          console.error('Error loading data:', e);
        }
      }
      
      setTransactions(transactionList);
      updateStatistics(transactionList);
    } catch (e) {
      console.error('Blockchain load failed:', e);
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Blockchain load failed" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      setTransactions([]);
    } finally { 
      setIsRefreshing(false); 
    }
  };

  const calculateRiskScore = (value1: number, value2: number) => {
    return Math.min(100, Math.max(0, (value1 * 0.6 + value2 * 0.4) * 10));
  };

  const updateStatistics = (data: TransactionData[]) => {
    const total = data.length;
    const highRisk = data.filter(t => t.riskScore > 70).length;
    const verified = data.filter(t => t.isVerified).length;
    const pending = data.filter(t => !t.isVerified).length;
    
    setStatistics({ total, highRisk, verified, pending });
  };

  const handleCreateClick = () => {
    if (!isConnected) {
      setShowConnectPrompt(true);
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Connect wallet to create" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    
    if (!isInitialized || fhevmInitializing) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "FHEVM initializing" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    
    setShowCreateModal(true);
  };

  const createTransaction = async () => {
    if (!isConnected || !address) { 
      setTransactionStatus({ visible: true, status: "error", message: "Connect wallet first" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return; 
    }
    
    if (!isInitialized) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "FHEVM not initialized" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    
    setCreatingTransaction(true);
    setTransactionStatus({ visible: true, status: "pending", message: "Creating with FHE..." });
    
    try {
      const contract = await getContractWithSigner();
      if (!contract) throw new Error("No contract");
      
      const encryptedValue = parseInt(newTransactionData.encryptedValue) || 0;
      const businessId = `tx-${Date.now()}`;
      
      const encryptedResult = await encrypt(contractAddress, address, encryptedValue);
      
      const tx = await contract.createBusinessData(
        businessId,
        newTransactionData.name,
        encryptedResult.encryptedData,
        encryptedResult.proof,
        parseInt(newTransactionData.publicValue1) || 0,
        0,
        newTransactionData.description
      );
      
      setTransactionStatus({ visible: true, status: "pending", message: "Waiting for confirmation..." });
      await tx.wait();
      
      setTransactionStatus({ visible: true, status: "success", message: "Transaction created!" });
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 2000);
      
      await loadTransactions();
      setShowCreateModal(false);
      setNewTransactionData({ name: "", encryptedValue: "", publicValue1: "", description: "" });
    } catch (e: any) {
      const errorMessage = e.message?.includes("user rejected transaction") 
        ? "Transaction rejected" 
        : "Submission failed: " + (e.message || "Unknown error");
      setTransactionStatus({ visible: true, status: "error", message: errorMessage });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
    } finally { 
      setCreatingTransaction(false); 
    }
  };

  const handleDecryptClick = async (businessId: string) => {
    if (!isConnected) {
      setShowConnectPrompt(true);
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Connect wallet to decrypt" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null;
    }
    
    if (!isInitialized) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "FHEVM not initialized" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null;
    }
    
    return await decryptData(businessId);
  };

  const decryptData = async (businessId: string): Promise<number | null> => {
    if (!isConnected || !address) { 
      setTransactionStatus({ visible: true, status: "error", message: "Connect wallet first" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null; 
    }
    
    setIsDecrypting(true);
    try {
      const contractRead = await getContractReadOnly();
      if (!contractRead) return null;
      
      const businessData = await contractRead.getBusinessData(businessId);
      if (businessData.isVerified) {
        const storedValue = Number(businessData.decryptedValue) || 0;
        
        setTransactionStatus({ 
          visible: true, 
          status: "success", 
          message: "Data already verified" 
        });
        setTimeout(() => {
          setTransactionStatus({ visible: false, status: "pending", message: "" });
        }, 2000);
        
        return storedValue;
      }
      
      const contractWrite = await getContractWithSigner();
      if (!contractWrite) return null;
      
      const encryptedValueHandle = await contractRead.getEncryptedValue(businessId);
      
      const result = await verifyDecryption(
        [encryptedValueHandle],
        contractAddress,
        (abiEncodedClearValues: string, decryptionProof: string) => 
          contractWrite.verifyDecryption(businessId, abiEncodedClearValues, decryptionProof)
      );
      
      setTransactionStatus({ visible: true, status: "pending", message: "Verifying..." });
      
      const clearValue = result.decryptionResult.clearValues[encryptedValueHandle];
      
      await loadTransactions();
      
      setTransactionStatus({ visible: true, status: "success", message: "Decrypted successfully!" });
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 2000);
      
      return Number(clearValue);
      
    } catch (e: any) { 
      if (e.message?.includes("Data already verified")) {
        setTransactionStatus({ 
          visible: true, 
          status: "success", 
          message: "Already verified" 
        });
        setTimeout(() => {
          setTransactionStatus({ visible: false, status: "pending", message: "" });
        }, 2000);
        
        await loadTransactions();
        return null;
      }
      
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Decryption failed" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null; 
    } finally { 
      setIsDecrypting(false); 
    }
  };

  const handleCheckAvailability = async () => {
    try {
      const contract = await getContractReadOnly();
      if (!contract) throw new Error("No contract");
      
      const isAvailable = await contract.isAvailable();
      if (isAvailable) {
        setTransactionStatus({ 
          visible: true, 
          status: "success", 
          message: "Contract is available" 
        });
        setTimeout(() => {
          setTransactionStatus({ visible: false, status: "pending", message: "" });
        }, 2000);
      }
    } catch (e) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Check failed" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
    }
  };

  const filteredTransactions = transactions.filter(tx => {
    const matchesSearch = tx.name.toLowerCase().includes(searchTerm.toLowerCase()) || 
                         tx.id.toLowerCase().includes(searchTerm.toLowerCase());
    
    if (timeFilter === "today") {
      const now = Date.now() / 1000;
      return matchesSearch && (now - tx.timestamp) < 86400;
    } else if (timeFilter === "week") {
      const now = Date.now() / 1000;
      return matchesSearch && (now - tx.timestamp) < 604800;
    }
    
    return matchesSearch;
  });

  if (loading) return (
    <div className="loading-screen">
      <div className="fhe-spinner"></div>
      <p>Loading Sentinel...</p>
    </div>
  );

  return (
    <div className="app-container">
      <header className="app-header">
        <div className="logo">
          <h1>SentryCipher_Pro</h1>
          <div className="logo-subtitle">Silent Compliance Sentinel</div>
        </div>
        
        <nav className="main-nav">
          <button 
            className={`nav-btn ${activeTab === "dashboard" ? "active" : ""}`}
            onClick={() => setActiveTab("dashboard")}
          >
            Dashboard
          </button>
          <button 
            className={`nav-btn ${activeTab === "monitor" ? "active" : ""}`}
            onClick={() => setActiveTab("monitor")}
          >
            Real-time Monitor
          </button>
          <button 
            className={`nav-btn ${activeTab === "analytics" ? "active" : ""}`}
            onClick={() => setActiveTab("analytics")}
          >
            Analytics
          </button>
        </nav>
        
        <div className="header-actions">
          <button 
            onClick={handleCreateClick} 
            className={`create-btn ${!isConnected || !isInitialized ? 'disabled' : ''}`}
            title={!isConnected ? "Connect wallet" : !isInitialized ? "Initializing..." : ""}
          >
            + New Transaction
          </button>
          <button 
            onClick={handleCheckAvailability}
            className="check-btn"
          >
            Check Status
          </button>
          <div className="wallet-connect-wrapper">
            <ConnectButton accountStatus="address" chainStatus="icon" showBalance={false}/>
          </div>
        </div>
      </header>
      
      {!isConnected && (
        <div className="connection-banner">
          <div className="banner-content">
            <span className="banner-icon">🔐</span>
            <div className="banner-text">
              <strong>Connect Wallet</strong> to initialize FHE and enable encryption/decryption
            </div>
            <button 
              className="banner-close" 
              onClick={() => setShowConnectPrompt(false)}
            >
              ×
            </button>
          </div>
        </div>
      )}
      
      {showConnectPrompt && (
        <div className="modal-overlay">
          <div className="connect-prompt-modal">
            <div className="modal-header">
              <h2>Wallet Required</h2>
              <button onClick={() => setShowConnectPrompt(false)} className="close-modal">&times;</button>
            </div>
            
            <div className="modal-body">
              <div className="connect-icon">🔐</div>
              <h3>Wallet Connection Required</h3>
              <p>To perform FHE operations:</p>
              
              <div className="connect-steps">
                <div className="step">
                  <div className="step-number">1</div>
                  <div className="step-content">
                    <h4>Connect Wallet</h4>
                    <p>Connect your wallet using button in top right</p>
                  </div>
                </div>
                
                <div className="step">
                  <div className="step-number">2</div>
                  <div className="step-content">
                    <h4>Initialize FHE</h4>
                    <p>FHEVM will auto initialize</p>
                  </div>
                </div>
              </div>
              
              <div className="wallet-connect-center">
                <ConnectButton accountStatus="address" chainStatus="icon" showBalance={false}/>
              </div>
            </div>
          </div>
        </div>
      )}
      
      <div className="dashboard-container">
        <div className="stats-grid">
          <div className="stat-card purple">
            <h3>Total Transactions</h3>
            <div className="stat-number">{statistics.total}</div>
            <div className="stat-trend">FHE Protected</div>
          </div>
          
          <div className="stat-card blue">
            <h3>High Risk</h3>
            <div className="stat-number">{statistics.highRisk}</div>
            <div className="stat-trend">Require Review</div>
          </div>
          
          <div className="stat-card pink">
            <h3>Verified</h3>
            <div className="stat-number">{statistics.verified}</div>
            <div className="stat-trend">On-chain</div>
          </div>
          
          <div className="stat-card green">
            <h3>Pending</h3>
            <div className="stat-number">{statistics.pending}</div>
            <div className="stat-trend">Need Decryption</div>
          </div>
        </div>
        
        <div className="main-content">
          <div className="content-header">
            <h2>Transaction Monitor</h2>
            <div className="controls">
              <div className="search-box">
                <input 
                  type="text" 
                  placeholder="Search transactions..." 
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                />
              </div>
              <select 
                className="time-filter"
                value={timeFilter}
                onChange={(e) => setTimeFilter(e.target.value)}
              >
                <option value="all">All Time</option>
                <option value="today">Today</option>
                <option value="week">This Week</option>
              </select>
              <button 
                onClick={loadTransactions} 
                className="refresh-btn" 
                disabled={isRefreshing}
              >
                {isRefreshing ? "Refreshing..." : "Refresh"}
              </button>
            </div>
          </div>
          
          <div className="transactions-table">
            <div className="table-header">
              <div className="table-cell">ID</div>
              <div className="table-cell">Name</div>
              <div className="table-cell">Risk Score</div>
              <div className="table-cell">Status</div>
              <div className="table-cell">Created</div>
              <div className="table-cell">Actions</div>
            </div>
            
            {filteredTransactions.length === 0 ? (
              <div className="no-data">
                <p>No transactions found</p>
                <button 
                  className={`create-btn ${!isConnected || !isInitialized ? 'disabled' : ''}`}
                  onClick={handleCreateClick}
                  title={!isConnected ? "Connect wallet" : "Create First"}
                >
                  {!isConnected ? "Connect to Create" : "Create Transaction"}
                </button>
              </div>
            ) : (
              filteredTransactions.map((tx, index) => (
                <div 
                  className={`table-row ${tx.isVerified ? "verified" : ""}`} 
                  key={index}
                  onClick={() => setSelectedTransaction(tx)}
                >
                  <div className="table-cell">{tx.id.substring(0, 8)}...</div>
                  <div className="table-cell">{tx.name}</div>
                  <div className="table-cell">
                    <div className="risk-meter">
                      <div 
                        className={`risk-fill ${tx.riskScore > 70 ? "high" : tx.riskScore > 30 ? "medium" : "low"}`}
                        style={{ width: `${tx.riskScore}%` }}
                      />
                      <span>{tx.riskScore.toFixed(0)}</span>
                    </div>
                  </div>
                  <div className="table-cell">
                    <span className={`status-badge ${tx.status.toLowerCase().replace(" ", "-")}`}>
                      {tx.status}
                    </span>
                  </div>
                  <div className="table-cell">
                    {new Date(tx.timestamp * 1000).toLocaleDateString()}
                  </div>
                  <div className="table-cell">
                    <button 
                      className={`action-btn ${tx.isVerified ? "verified" : "decrypt"}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDecryptClick(tx.id);
                      }}
                      disabled={!isConnected || tx.isVerified}
                    >
                      {tx.isVerified ? "Verified" : "Decrypt"}
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
          
          <div className="flow-section">
            <h3>FHE Processing Flow</h3>
            <div className="flow-steps">
              <div className="flow-step">
                <div className="step-icon">1</div>
                <div className="step-content">
                  <h4>Homomorphic Encryption</h4>
                  <p>Integer data encrypted with FHE 🔐</p>
                </div>
              </div>
              <div className="flow-arrow">→</div>
              <div className="flow-step">
                <div className="step-icon">2</div>
                <div className="step-content">
                  <h4>On-chain Storage</h4>
                  <p>Encrypted data stored publicly</p>
                </div>
              </div>
              <div className="flow-arrow">→</div>
              <div className="flow-step">
                <div className="step-icon">3</div>
                <div className="step-content">
                  <h4>Client Decryption</h4>
                  <p>Offline decryption with relayer-sdk</p>
                </div>
              </div>
              <div className="flow-arrow">→</div>
              <div className="flow-step">
                <div className="step-icon">4</div>
                <div className="step-content">
                  <h4>On-chain Verification</h4>
                  <p>FHE.checkSignatures validation</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
      
      {showCreateModal && (
        <ModalCreateTransaction 
          onSubmit={createTransaction} 
          onClose={() => setShowCreateModal(false)} 
          creating={creatingTransaction} 
          transactionData={newTransactionData} 
          setTransactionData={setNewTransactionData}
          isEncrypting={isEncrypting}
        />
      )}
      
      {selectedTransaction && (
        <TransactionDetailModal 
          transaction={selectedTransaction} 
          onClose={() => { 
            setSelectedTransaction(null); 
          }} 
          isDecrypting={isDecrypting || fheIsDecrypting} 
          decryptData={() => handleDecryptClick(selectedTransaction.id)}
          isConnected={isConnected}
          isFhevmInitialized={isInitialized && !fhevmInitializing}
        />
      )}
      
      {transactionStatus.visible && (
        <div className="notification-modal">
          <div className="notification-content">
            <div className={`notification-icon ${transactionStatus.status}`}>
              {transactionStatus.status === "pending" && <div className="fhe-spinner"></div>}
              {transactionStatus.status === "success" && <div className="success-icon">✓</div>}
              {transactionStatus.status === "error" && <div className="error-icon">✗</div>}
            </div>
            <div className="notification-message">{transactionStatus.message}</div>
          </div>
        </div>
      )}
    </div>
  );
};

const ModalCreateTransaction: React.FC<{
  onSubmit: () => void; 
  onClose: () => void; 
  creating: boolean;
  transactionData: any;
  setTransactionData: (data: any) => void;
  isEncrypting: boolean;
}> = ({ onSubmit, onClose, creating, transactionData, setTransactionData, isEncrypting }) => {
  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const { name, value } = e.target;
    if (name === 'encryptedValue' || name === 'publicValue1') {
      const intValue = value.replace(/[^\d]/g, '');
      setTransactionData({ ...transactionData, [name]: intValue });
    } else {
      setTransactionData({ ...transactionData, [name]: value });
    }
  };

  return (
    <div className="modal-overlay">
      <div className="create-transaction-modal">
        <div className="modal-header">
          <h2>New Transaction</h2>
          <button onClick={onClose} className="close-modal">&times;</button>
        </div>
        
        <div className="modal-body">
          <div className="fhe-notice">
            <strong>FHE Encryption</strong>
            <p>Transaction value encrypted with FHE (Integer only)</p>
          </div>
          
          <div className="form-group">
            <label>Transaction Name *</label>
            <input 
              type="text" 
              name="name" 
              value={transactionData.name} 
              onChange={handleChange} 
              placeholder="Enter name..." 
            />
          </div>
          
          <div className="form-group">
            <label>Encrypted Value (Integer) *</label>
            <input 
              type="number" 
              name="encryptedValue" 
              value={transactionData.encryptedValue} 
              onChange={handleChange} 
              placeholder="Enter value..." 
              step="1"
              min="0"
            />
            <div className="data-type-label">FHE Encrypted</div>
          </div>
          
          <div className="form-group">
            <label>Risk Score (1-100) *</label>
            <input 
              type="number" 
              min="1" 
              max="100" 
              name="publicValue1" 
              value={transactionData.publicValue1} 
              onChange={handleChange} 
              placeholder="Enter score..." 
            />
            <div className="data-type-label">Public Data</div>
          </div>
          
          <div className="form-group">
            <label>Description</label>
            <textarea 
              name="description" 
              value={transactionData.description} 
              onChange={handleChange} 
              placeholder="Enter description..." 
              rows={3}
            />
          </div>
        </div>
        
        <div className="modal-footer">
          <button onClick={onClose} className="cancel-btn">Cancel</button>
          <button 
            onClick={onSubmit} 
            disabled={creating || isEncrypting || !transactionData.name || !transactionData.encryptedValue || !transactionData.publicValue1} 
            className="submit-btn"
          >
            {creating || isEncrypting ? "Encrypting..." : "Create Transaction"}
          </button>
        </div>
      </div>
    </div>
  );
};

const TransactionDetailModal: React.FC<{
  transaction: TransactionData;
  onClose: () => void;
  isDecrypting: boolean;
  decryptData: () => Promise<number | null>;
  isConnected: boolean;
  isFhevmInitialized: boolean;
}> = ({ transaction, onClose, isDecrypting, decryptData, isConnected, isFhevmInitialized }) => {
  const [decryptedValue, setDecryptedValue] = useState<number | null>(null);

  const handleDecrypt = async () => {
    if (!isConnected) return;
    if (!isFhevmInitialized) return;
    
    const value = await decryptData();
    if (value !== null) {
      setDecryptedValue(value);
    }
  };

  return (
    <div className="modal-overlay">
      <div className="transaction-detail-modal">
        <div className="modal-header">
          <h2>Transaction Details</h2>
          <button onClick={onClose} className="close-modal">&times;</button>
        </div>
        
        <div className="modal-body">
          <div className="info-grid">
            <div className="info-item">
              <span>Transaction ID:</span>
              <strong>{transaction.id}</strong>
            </div>
            <div className="info-item">
              <span>Name:</span>
              <strong>{transaction.name}</strong>
            </div>
            <div className="info-item">
              <span>Creator:</span>
              <strong>{transaction.creator.substring(0, 6)}...{transaction.creator.substring(38)}</strong>
            </div>
            <div className="info-item">
              <span>Created:</span>
              <strong>{new Date(transaction.timestamp * 1000).toLocaleString()}</strong>
            </div>
            <div className="info-item">
              <span>Risk Score:</span>
              <strong>{transaction.publicValue1}/100</strong>
            </div>
            <div className="info-item">
              <span>Status:</span>
              <strong className={`status-text ${transaction.status.toLowerCase().replace(" ", "-")}`}>
                {transaction.status}
              </strong>
            </div>
          </div>
          
          <div className="data-section">
            <h3>Encrypted Data</h3>
            <div className="encrypted-data">
              <div className="data-row">
                <div className="data-label">Encrypted Value:</div>
                <div className="data-value">
                  {transaction.isVerified ? 
                    `${transaction.decryptedValue} (Verified)` : 
                    decryptedValue !== null ? 
                    `${decryptedValue} (Decrypted)` : 
                    "🔒 FHE Encrypted"
                  }
                </div>
                {!isConnected ? (
                  <button 
                    className="decrypt-btn disabled"
                    title="Connect wallet"
                  >
                    🔐 Connect
                  </button>
                ) : !isFhevmInitialized ? (
                  <button 
                    className="decrypt-btn disabled"
                    title="Initializing..."
                  >
                    ⏳ Initializing
                  </button>
                ) : (
                  <button 
                    className={`decrypt-btn ${(transaction.isVerified || decryptedValue !== null) ? 'verified' : ''}`}
                    onClick={handleDecrypt} 
                    disabled={isDecrypting}
                  >
                    {isDecrypting ? (
                      "Decrypting..."
                    ) : transaction.isVerified ? (
                      "✅ Verified"
                    ) : decryptedValue !== null ? (
                      "🔄 Re-verify"
                    ) : (
                      "🔓 Decrypt"
                    )}
                  </button>
                )}
              </div>
            </div>
          </div>
          
          <div className="description-section">
            <h3>Description</h3>
            <p>{transaction.description}</p>
          </div>
          
          {transaction.isVerified && (
            <div className="verification-section">
              <div className="verification-badge">
                <span className="badge-icon">✓</span>
                <span className="badge-text">On-chain Verified</span>
              </div>
              <p>This transaction has been decrypted and verified on-chain using FHE.</p>
            </div>
          )}
        </div>
        
        <div className="modal-footer">
          <button onClick={onClose} className="close-btn">Close</button>
          {!transaction.isVerified && isConnected && isFhevmInitialized && (
            <button 
              onClick={handleDecrypt} 
              disabled={isDecrypting}
              className="verify-btn"
            >
              {isDecrypting ? "Verifying..." : "Verify"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

export default App;