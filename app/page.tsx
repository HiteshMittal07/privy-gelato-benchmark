"use client";

import { useEffect, useMemo, useState, useRef } from "react";
import { Loader2 } from "lucide-react";
import { MetricsLabels } from "@/components/MetricsLabels";
import { Card, CardElement } from "@/components/Card";
import { formatTxHash } from "@/lib/utils";
import GelatoIcon from "@/public/gelato.svg";
import { useMetricMethods } from "@/hooks/useMetricMethods";
import CoinbaseIcon from "@/public/coinbase-logo.svg";
import PrivyIcon from "@/public/privy.svg";

export default function GelatoPrivy() {
  const [startedToRun, setStartedToRun] = useState(false);
  const [isBenchmarkRunning, setIsBenchmarkRunning] = useState(false);
  const [accountCreationLoading, setAccountCreationLoading] = useState(false);
  const [txLoading, setTxLoading] = useState(false);
  const [accountsCreated, setAccountsCreated] = useState(false);
  const [ethPrice, setEthPrice] = useState(0);
  const [gelatoAccountCreationMetrics, setGelatoAccountCreationMetrics] = useState<CardElement[]>([]);
  const [coinbaseGelatoAccountCreationMetrics, setCoinbaseGelatoAccountCreationMetrics] = useState<CardElement[]>([]);
  const [coinbaseAccountCreationMetrics, setCoinbaseAccountCreationMetrics] = useState<CardElement[]>([]);
  const [gelatoTxMetrics, setGelatoTxMetrics] = useState<any>([]);
  const [privyTxMetrics, setPrivyTxMetrics] = useState<any>([]);
  const [txData, setTxData] = useState<any>(null);
  const [scrollPosition, setScrollPosition] = useState(0);
  const accountCreationRef = useRef<HTMLDivElement>(null);
  const transactionRef = useRef<HTMLDivElement>(null);

  // Get the mutations from the hook
  const {
    useGelatoMutation: gelatoMutation,
    usePrivyMutation: privyMutation,
  } = useMetricMethods();

  const fetchETHPrice = async (priceId: string) => {
    try {
      const response = await fetch(
        `https://hermes.pyth.network/v2/updates/price/latest?ids[]=${priceId}`
      );
      if (!response.ok) {
        throw new Error("Failed to fetch price data");
      }
      const data = await response.json();
      return data;
    } catch (error) {
      console.error("Error fetching Pyth price:", error);
      throw error;
    }
  };

  useEffect(() => {
    async function fetchPrice() {
      const ethPrice = await fetchETHPrice(
        "0xff61491a931112ddf1bd8147cd1b641375f79f5825126d665480874634fd0ace"
      );
      setEthPrice(Number(ethPrice.parsed[0].price.price) / 10 ** 8);
    }
    fetchPrice();
  }, [isBenchmarkRunning]);


  useEffect(() => {
    if (
      txData?.gelatoTx?.type === "transaction" &&
      txData?.privyTx?.type === "transaction"
    ) {
      setGelatoTxMetrics(gelatoMetricsElements());
      setPrivyTxMetrics(privyMetricsElements());
    }
  }, [txData]);

  async function handleRunBenchmarks() {
    setIsBenchmarkRunning(true);
    setStartedToRun(true);
    setTxLoading(false);
    setTxData(null);
    setGelatoTxMetrics([]);
    setPrivyTxMetrics([]);
    try {
   
      setTxLoading(true);
      const [gelatoTx, privyTx] = await Promise.all([
        gelatoMutation.mutateAsync(),
        privyMutation.mutateAsync(),
      ]);
      setTxData({
        gelatoTx,
        privyTx,
      });
      setTxLoading(false);
    } catch (error) {
      console.error("Error running benchmarks:", error);
      setTxLoading(false);
    } finally {
      setIsBenchmarkRunning(false);
    }
  }


  const gelatoMetricsElements = () => {
    if (
      txData?.gelatoTx?.type === "transaction" &&
      txData?.privyTx?.type === "transaction"
    ) {
      const latencyImprovement =
        ((Number(txData.gelatoTx.latency) - Number(txData.privyTx.latency)) /
          Number(txData.privyTx.latency)) *
        100;
      const l1GasImprovement =
        ((Number(txData.privyTx.l1Gas) - Number(txData.gelatoTx.l1Gas)) /
          Number(txData.privyTx.l1Gas)) *
        100 *
        -1;
      const l2GasImprovement =
        ((Number(txData.privyTx.l2Gas) - Number(txData.gelatoTx.l2Gas)) /
          Number(txData.privyTx.l2Gas)) *
        100 *
        -1;
      const actualUserOpGasImprovement =
        ((Number(txData.privyTx.actualUserOpGas) - Number(txData.gelatoTx.actualUserOpGas)) /
          Number(txData.privyTx.actualUserOpGas)) *
        100 *
        -1;
      const totalTxFeeImprovement =
        ((Number(txData.privyTx.totalTxFee) - Number(txData.gelatoTx.totalTxFee)) /
          Number(txData.privyTx.totalTxFee)) *
        100 *
        -1;
      return [
        ...(Number(txData.gelatoTx.latency) <= Number(txData.privyTx.latency)
          ? [
              {
                value: txData.gelatoTx.latency,
                improvement: `${latencyImprovement.toFixed(2)}% Latency`,
              },
            ]
          : []),
        {
          value: txData.gelatoTx.l1Gas,
          improvement: `${l1GasImprovement.toFixed(2)}% Gas`,
        },
        {
          value: txData.gelatoTx.l2Gas,
          improvement: `${l2GasImprovement.toFixed(2)}% Gas`,
        },
        {
          value: txData.gelatoTx.actualUserOpGas,
          improvement: `${actualUserOpGasImprovement.toFixed(2)}% Gas`,
        },
        {
          value: txData.gelatoTx.totalTxFee,
          improvement: `${totalTxFeeImprovement.toFixed(2)}% ETH`,
        },
        {
          value: formatTxHash(txData.gelatoTx.txHash),
          url: `https://sepolia.basescan.org/tx/${txData.gelatoTx.txHash}`,
        },
      ];
    }
    return [];
  };

  
  const privyMetricsElements = () => {
    if (
      txData?.privyTx?.type === "transaction" &&
      txData?.gelatoTx?.type === "transaction"
    ) {
      return [
        ...(Number(txData.gelatoTx.latency) <= Number(txData.privyTx.latency)
          ? [
              {
                value: txData.privyTx.latency,
              },
            ]
          : []),
        {
          value: txData.privyTx.l1Gas,
        },
        {
          value: txData.privyTx.l2Gas,
        },
        {
          value: txData.privyTx.actualUserOpGas,
        },
        {
          value: txData.privyTx.totalTxFee,
        },
        {
          value: formatTxHash(txData.privyTx.txHash),
          url: `https://sepolia.basescan.org/tx/${txData.privyTx.txHash}`,
        },
      ];
    }
    return [];
  };

  const handleScroll = (e: React.UIEvent<HTMLDivElement>) => {
    const newScrollPosition = e.currentTarget.scrollLeft;
    setScrollPosition(newScrollPosition);
  };

  useEffect(() => {
    if (accountCreationRef.current) {
      accountCreationRef.current.scrollLeft = scrollPosition;
    }
    if (transactionRef.current) {
      transactionRef.current.scrollLeft = scrollPosition;
    }
  }, [scrollPosition]);

  return (
    <div className="w-full mx-auto px-4 md:px-6 lg:px-8 max-w-[1400px]">
      <div className="text-center mb-6 md:mb-10">
        <h1 className="text-[24px] md:text-[32px] font-[600] mb-1 md:mb-2 leading-[28px] md:leading-[32px]">
          Gelato Privy
        </h1>
        <span className="text-[#585858] text-[16px] md:text-[18px] leading-[20px] md:leading-[24px]">
          Benchmarking
        </span>
      </div>

      {/* Desktop View - Transaction grid layout */}
      {/* Transaction Metrics */}
      <div className="text-center mb-6 md:mb-10 mt-6">
        <h1 className="text-[24px] md:text-[32px] font-[600] mb-1 md:mb-2 leading-[28px] md:leading-[32px]">
          Transaction Metrics
        </h1>
      </div>
      <div
        ref={transactionRef}
        onScroll={handleScroll}
        className={`grid grid-cols-[100px_220px_220px] md:grid-cols-[180px_1fr_1fr] gap-0 rounded-lg overflow-auto lg:overflow-hidden`}
      >
        <MetricsLabels
          metrics={[
            ...(txData?.gelatoTx?.type === "transaction" &&
            txData?.privyTx?.type === "transaction" &&
            Number(txData?.gelatoTx.latency) <= Number(txData?.privyTx.latency)
              ? [{ label: "Latency (s)", tooltipText: "Latency" }]
              : []),
            {
              label: "L1 Gas",
              tooltipText: "L1 Gas",
            },
            {
              label: "L2 Gas",
              tooltipText: "L2 Gas",
            },
            {
              label: "Actual Gas Used",
              tooltipText: "Actual gas used for the transaction",
            },
            {
              label: "Actual Gas Cost",
              tooltipText: "Actual gas cost for the transaction",
            },
            {
              label: "Tx Hash",
              tooltipText: "Tx Hash",
            },
          ]}
          emptyElementClassName="h-[200px] sm:h-[220px] md:h-[240px]"
        />
        <Card
          title="Gelato"
          description="Description"
          elements={gelatoTxMetrics as CardElement[]}
          icons={[
            <GelatoIcon
              className="w-10 h-10 rounded-full border-2 border-white"
              key="gelato"
            />,
          ]}
          loading={txLoading}
          isNew
          highlight
          type="transaction"
          accountType="Gelato"
          paymentType="Sponsored"
          paymasterType="Gelato"
          standardType="7702"
          usdcPrice={ethPrice}
        />
        <Card
          title="Privy"
          description="Description"
          elements={privyTxMetrics as CardElement[]}
          icons={[
            <PrivyIcon
              className="w-10 h-10 rounded-full border-2 border-white"
              key="privy"
            />,
          ]}
          loading={txLoading}
          type="transaction"
          accountType="Kernel"
          paymentType="Sponsored"
          paymasterType="Pimlico"
          standardType="7702 & 4337"
          usdcPrice={ethPrice}
        />
      </div>

      <div className="flex justify-center mt-8">
        <button
          className="h-[48px] bg-black text-white py-3 px-6 rounded-md hover:bg-gray-800 transition-colors flex items-center justify-center text-center disabled:bg-gray-400 disabled:cursor-not-allowed disabled:hover:bg-gray-400"
          onClick={handleRunBenchmarks}
          disabled={isBenchmarkRunning}
        >
          {isBenchmarkRunning ? (
            <div className="flex items-center justify-center gap-x-2 w-full">
              <Loader2 className="animate-spin w-6 h-6 text-white" />
              <span className="text-lg md:text-xl font-semibold text-white animate-pulse tracking-wide">
                {accountCreationLoading
                  ? "Creating Accounts..."
                  : "Sending Transactions..."}
              </span>
            </div>
          ) : (
            "Run Benchmark"
          )}
        </button>
      </div>
    </div>
  );
}
