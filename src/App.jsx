import React, { useEffect, useState } from "react";
import { CONTRACT_ABI, CONTRACT_ADDRESS } from "./constants/contract";
import { ethers } from "ethers";

function App() {
  const [currentBalance, setCurrentBalance] = useState(null);
  const [account, setAccount] = useState(null);
  const [signerContract, setSignerContract] = useState(null);
  const [readProvider, setReadProvider] = useState(null);
  const [readContract, setReadContract] = useState(null);
  const [transfers, setTransfers] = useState([]);
  const [walletName, setWalletName] = useState(null);
  const [message, setMessage] = useState('');
  const [tipAmount, setTipAmount] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [isConnected, setIsConnected] = useState(false);

  const fetchTransfers = async (contract) => {
    try {
      const currentBlock = await readProvider.getBlockNumber();
      const fromBlock = Math.max(0, currentBlock - 450);
      
      const [tips, withdrawals] = await Promise.all([
        contract.queryFilter(contract.filters.Tipped(), fromBlock),
        contract.queryFilter(contract.filters.Withdrawls(), fromBlock)
      ]);

      const tipMapped = tips.map((e) => ({
        sender: e.args.sender,
        amount: ethers.utils.formatEther(e.args.amount),
        type: "tip",
        blocknumber: e.blockNumber,
      }));

      const withdrawalMapped = withdrawals.map((e) => ({
        sender: e.args.sender,
        amount: ethers.utils.formatEther(e.args.amount),
        type: "withdrawal",
        blocknumber: e.blockNumber,
      }));

      return [...tipMapped, ...withdrawalMapped].sort(
        (a, b) => a.blocknumber - b.blocknumber
      );
    } catch (err) {
      console.error("Error fetching transfers: ", err);
      return [];
    }
  };

  const fetchContractData = async (contract, provider) => {
    try {
      setIsLoading(true);
      const [currentBalance, transfers] = await Promise.all([
        provider.getBalance(CONTRACT_ADDRESS),
        fetchTransfers(contract)
      ]);
      setCurrentBalance(ethers.utils.formatEther(currentBalance));
      setTransfers(transfers);
    } catch (err) {
      console.error("Error fetching contract data:", err);
      setMessage("Failed to fetch contract data");
    } finally {
      setIsLoading(false);
    }
  };

  // Initialize provider and contract
  useEffect(() => {
    const init = async () => {
      try {
        const provider = new ethers.providers.JsonRpcProvider(
          "https://eth-sepolia.g.alchemy.com/v2/w8o5cu28FquwuK9G0RSSxGdLZnDqN1in"
        );
        const contract = new ethers.Contract(
          CONTRACT_ADDRESS,
          CONTRACT_ABI,
          provider
        );

        // Test the connection
        await provider.getBlockNumber();
        const balance = await provider.getBalance(CONTRACT_ADDRESS);
        setCurrentBalance(ethers.utils.formatEther(balance));
        
        setReadProvider(provider);
        setReadContract(contract);
        setIsConnected(true);
      } catch (err) {
        console.error("Initialization failed: ", err);
        setMessage("Failed to connect to blockchain");
        setIsConnected(false);
      }
    };
    init();
  }, []);

  // Fetch data when readContract is ready
  useEffect(() => {
    if (!readContract || !readProvider) return;
    
    fetchContractData(readContract, readProvider);

    // Listen for events
    const updateOnEvent = () => {
      fetchContractData(readContract, readProvider);
    };

    readContract.on("Tipped", updateOnEvent);
    readContract.on("Withdrawls", updateOnEvent);

    return () => {
      if (readContract) {
        readContract.off("Tipped", updateOnEvent);
        readContract.off("Withdrawls", updateOnEvent);
      }
    };
  }, [readContract, readProvider]);

  // Connect wallet
  const connectWallet = async () => {
    if (!window.ethereum) {
      alert("No Ethereum wallet detected");
      return;
    }
    try {
      setMessage("Connecting wallet...");
      const web3Provider = new ethers.providers.Web3Provider(window.ethereum);
      await web3Provider.send("eth_requestAccounts", []);
      const signer = web3Provider.getSigner();
      const address = await signer.getAddress();

      const connectedContract = new ethers.Contract(
        CONTRACT_ADDRESS,
        CONTRACT_ABI,
        signer
      );

      setAccount(address);
      setWalletName("MetaMask");
      setSignerContract(connectedContract);
      setMessage("Wallet connected successfully");
    } catch (err) {
      console.error(err);
      setMessage("Failed to connect wallet");
    }
  };

  const handleDonate = async () => {
    if (!signerContract || !tipAmount || isNaN(tipAmount)) {
      setMessage('Please connect wallet and enter a valid amount');
      return;
    }
    try {
      setMessage('Sending tip...');
      const tx = await signerContract.signer.sendTransaction({
        to: CONTRACT_ADDRESS,
        value: ethers.utils.parseEther(tipAmount),
      });
      await tx.wait();
      setMessage('Tip sent successfully!');
      setTipAmount('');
      fetchContractData(readContract, readProvider);
    } catch (err) {
      console.error(err);
      setMessage('Failed to send tip: ' + err.message);
    }
  };
  const withdraw = async () => {
    if(!signerContract) return;
    try{
      setMessage('Withdrawing  Funds.......');
      const tx = await signerContract.withdraw();
      console.log("withdraw txn hash: ", tx.hash);
      await tx.wait();
      setMessage('withdraw successfull');
      fetchContractData(readContract,readProvider);
    } catch(err){
      setMessage("withdraw failed: " + (err.message || "unknown error"));
    }
  }

  return (
    <div className="p-6 max-w-xl mx-auto bg-white shadow rounded">
      <h1 className="text-xl font-bold mb-4">TipJar Dashboard</h1>

      {!account ? (
        <button
          onClick={connectWallet}
          className="bg-blue-600 text-white px-4 py-2 rounded hover:bg-blue-700"
        >
          Connect Wallet
        </button>
      ) : (
        <p className="mb-2 text-green-600">
          Connected with {walletName}: {account.substring(0, 6)}...{account.substring(account.length - 4)}
        </p>
      )}

      {isLoading ? (
        <p className="mb-2">Loading balance...</p>
      ) : (
        <p className="mb-2">Contract Balance: {currentBalance} ETH</p>
      )}

      <div className="mt-4">
        <input
          type="text"
          value={tipAmount}
          onChange={(e) => setTipAmount(e.target.value)}
          placeholder="Enter amount in ETH"
          className="border px-3 py-1 rounded w-full mb-2"
          disabled={!account}
        />
        <button
          onClick={handleDonate}
          disabled={!account || isLoading}
          className="bg-green-600 text-white px-4 py-2 rounded hover:bg-green-700 disabled:opacity-50"
        >
          {isLoading ? 'Processing...' : 'Donate'}
        </button>
        <button
          onClick={withdraw}
          disabled={!account}
          className="bg-purple-600 text-white w-full py-2 rounded hover:bg-purple-700 disabled:opacity-50"
        >
          {account ? 'Withdraw funds' : 'Connect Wallet to Withdraw'}
        </button>
      </div>

      <h2 className="text-lg font-semibold mt-4 mb-2">Recent Transfers:</h2>
      {isLoading ? (
        <p>Loading transfers...</p>
      ) : transfers.length === 0 ? (
        <p>No transfers found</p>
      ) : (
        <ul className="space-y-1 text-sm">
          {transfers.slice(0, 20).map((tx, idx) => ( 
            <li key={idx} className="border-b py-1">
              <span className="font-mono">{tx.sender.substring(0, 8)}...</span>
              {tx.type === "tip" ? " tipped " : " withdrew "}
              {tx.amount} ETH
              <br />
              <span className="text-gray-500 text-xs">Block: {tx.blocknumber}</span>
            </li>
          ))}
        </ul>
      )}

      {message && (
        <p className={`mt-2 ${message.includes('success') ? 'text-green-500' : 'text-red-500'}`}>
          {message}
        </p>
      )}
    </div>
  );
}

export default App;