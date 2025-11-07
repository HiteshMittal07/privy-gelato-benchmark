import { useMutation } from "@tanstack/react-query";
import { privateKeyToAccount } from "viem/accounts";
import {
  createWalletClient,
  createPublicClient,
  formatEther,
  Block,
} from "viem";
import { baseSepolia } from "viem/chains";
import { http } from "viem";
import {
  createGelatoSmartWalletClient,
} from "@gelatonetwork/smartwallet";

import { gelato } from "@gelatonetwork/smartwallet/accounts";
import retry from "async-retry";
import {
  generateAuthorizationSignature,
  WalletApiRequestSignatureInput,
} from "@privy-io/node";
import { entryPoint07Address } from "viem/account-abstraction";
// Create a public client to be used by all mutations
const publicClient = createPublicClient({
  chain: baseSepolia,
  transport: http(""),
});

interface AccountMetrics {
  type: "accountCreation";
  accountCreationTime: string;
  accountCreationGas: string;
}

interface TransactionMetrics {
  type: "transaction";
  latency: string;
  actualUserOpGas: string;
  l1Gas: string;
  l2Gas: string;
  txHash: string;
  totalTxFee: string;
}
function encodeNonce(key: bigint, seq: bigint): bigint {
  return (key << BigInt(64)) | seq;
}
export const useMetricMethods = () => {

  const useGelatoMutation = useMutation({
    mutationFn: async (): Promise<AccountMetrics | TransactionMetrics> => {
      try {
        const privateKey = process.env
          .NEXT_PUBLIC_GELATO_PRIVATE_KEY as `0x${string}`;
        const gelatoApiKey = process.env.NEXT_PUBLIC_GELATO_API_KEY as string;
        const owner = privateKeyToAccount(privateKey);

        const account = await gelato({
          client: publicClient,
          owner,
        });

        const client = createWalletClient({
          account,
          chain: baseSepolia,
          transport: http(),
        });

        const swc = await createGelatoSmartWalletClient(client, {
          apiKey: gelatoApiKey,
        });

        const attempt1Signed = await swc.signCalls({
          calls: [
            {
              data: "0xd09de08a",
              to: "0xEEeBe2F778AA186e88dCf2FEb8f8231565769C27",
              value: BigInt(0),
            },
          ],
          nonce: encodeNonce(BigInt(Date.now()), BigInt(0)),
        });

        const txStart = Date.now();
        // Send transaction via Gelato RPC API
        const gelatoResponse = await fetch("https://api.t.gelato.cloud/rpc", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-API-Key": gelatoApiKey,
          },
          body: JSON.stringify({
            jsonrpc: "2.0",
            id: 1,
            method: "relayer_sendTransaction",
            params: {
              capabilities: {
                sync: true,
              },
              chainId: "84532",
              to: account.address,
              data: attempt1Signed.data,
              payment: {
                type: "sponsored",
              },
            },
          }),
        });
        const result = await gelatoResponse.json();
        const transactionHash = result.result.receipt.transactionHash;
        let block: Block | undefined;
        const txReceipt = await retry(
          async (bail: (error: Error) => void) => {
            try {
              const receipt = await publicClient.getTransactionReceipt({
                hash: transactionHash as `0x${string}`,
              });
              block = await publicClient.getBlock({
                blockNumber: receipt.blockNumber,
              });
              if (!receipt) {
                throw new Error("Transaction receipt not found");
              }
              return receipt;
            } catch (error: any) {
              // If the error is that the transaction is not found yet, retry
              if (error.message?.includes("not be found")) {
                throw error; // This will trigger a retry
              }
              // For other errors, bail out
              bail(error);
              return;
            }
          },
          {
            retries: 5,
            minTimeout: 1000, // Wait 1 second between retries
            maxTimeout: 5000, // Maximum wait time between retries
          }
        );

        if (!txReceipt) {
          throw new Error("Failed to get transaction receipt after retries");
        }

        const l2GasUsed = txReceipt.gasUsed;
        const l1GasUsed = (txReceipt as any).l1GasUsed || "-";
        const totalGasUsed = l2GasUsed + l1GasUsed;
        const gasPrice = txReceipt.effectiveGasPrice || BigInt(0);
        const l1Fee = (txReceipt as any).l1Fee || BigInt(0);
        const totalTxFee = l1Fee + l2GasUsed * gasPrice;

        const latencyMs = Number(block?.timestamp) * 1000 - txStart;
        const latencyElapsed = latencyMs / 1000;

        // Return TransactionMetrics for transaction
        return {
          type: "transaction",
          latency: latencyElapsed.toFixed(2),
          actualUserOpGas: totalGasUsed.toString(),
          l1Gas: l1GasUsed.toString(),
          l2Gas: l2GasUsed.toString(),
          txHash: transactionHash as string,
          totalTxFee: formatEther(totalTxFee),
        };
      } catch (e) {
        console.error("Error in Gelato mutation:", e);
        // Return TransactionMetrics for error case
        return {
          type: "transaction",
          latency: "--",
          actualUserOpGas: "--",
          l1Gas: "--",
          l2Gas: "--",
          txHash: "--",
          totalTxFee: "--",
        };
      }
    },
  });

  const usePrivyMutation = useMutation({
    mutationFn: async (): Promise<AccountMetrics | TransactionMetrics> => {
      try {
        const privateKey = process.env
          .NEXT_PUBLIC_PRIVY_PRIVATE_KEY as `0x${string}`;
        const walletId = process.env.NEXT_PUBLIC_PRIVY_WALLET_ID as string;
        const appId = process.env.NEXT_PUBLIC_PRIVY_APP_ID as string;

        const input: WalletApiRequestSignatureInput = {
          version: 1,
          method: "POST",
          url: `https://api.privy.io/v1/wallets/${walletId}/rpc`,
          body: {
            method: "eth_sendTransaction",
            caip2: "eip155:84532",
            sponsor: true,
            params: {
              transaction: {
                to: "0xEEeBe2F778AA186e88dCf2FEb8f8231565769C27",
                data: "0xd09de08a",
              },
            },
          },
          headers: {
            "privy-app-id": appId,
          },
        };

        const signature = generateAuthorizationSignature({
          input,
          authorizationPrivateKey: privateKey,
        });
        const requestBody = {
          method: "eth_sendTransaction",
          caip2: "eip155:84532",
          sponsor: true,
          params: {
            transaction: {
              to: "0xEEeBe2F778AA186e88dCf2FEb8f8231565769C27",
              data: "0xd09de08a",
            },
          },
        };
        const basicAuth = Buffer.from(
          `${process.env.NEXT_PUBLIC_PRIVY_AUTH_USERNAME}:${process.env.NEXT_PUBLIC_PRIVY_AUTH_PASSWORD}`
        ).toString("base64");

        const txStart = Date.now();
        const response = await fetch(
          `https://api.privy.io/v1/wallets/${walletId}/rpc`,
          {
            method: "POST",
            headers: {
              Authorization: `Basic ${basicAuth}`,
              "privy-app-id": appId,
              "privy-authorization-signature": signature,
              "Content-Type": "application/json",
            },
            body: JSON.stringify(requestBody),
          }
        );

        const responseData = await response.json();
        const hash = responseData.data.hash;
        let block: Block | undefined;
        const txReceipt = await retry(
          async (bail: (error: Error) => void, attempt: number) => {
            try {
              // Force failure on first attempt
              if (attempt === 1) {
                throw new Error("Transaction could not be found");
              }

              const receipt = await publicClient.getTransactionReceipt({
                hash: hash as `0x${string}`,
              });
              block = await publicClient.getBlock({
                blockNumber: receipt.blockNumber,
              });
              if (!receipt) {
                throw new Error("Transaction receipt not found");
              }
              return receipt;
            } catch (error: any) {
              // If the error is that the transaction is not found yet, retry
              if (error.message?.includes("not be found")) {
                throw error; // This will trigger a retry
              }
              // For other errors, bail out
              bail(error);
              return;
            }
          },
          {
            retries: 5,
            minTimeout: 1000, // Wait 1 second between retries
            maxTimeout: 5000, // Maximum wait time between retries
          }
        );
        const logs = await publicClient.getLogs({
          address: entryPoint07Address,
          event: {
            type: "event",
            name: "UserOperationEvent",
            inputs: [
              { type: "bytes32", name: "userOpHash", indexed: true },
              { type: "address", name: "sender", indexed: true },
              { type: "address", name: "paymaster", indexed: true },
              { type: "uint256", name: "nonce" },
              { type: "bool", name: "success" },
              { type: "uint256", name: "actualGasCost" },
              { type: "uint256", name: "actualGasUsed" },
            ],
          },
          fromBlock: txReceipt?.blockNumber,
          toBlock: txReceipt?.blockNumber,
        });
        if (!block) {
          throw new Error("Block not found");
        }

        // Find the matching UserOperationEvent for our userOpHash
        const userOpEvent = logs.find((log) => log.transactionHash === hash);
        const actualGasUsed = userOpEvent
          ? (userOpEvent.args as any).actualGasUsed.toString()
          : txReceipt?.gasUsed.toString();
        const actualGasCost = userOpEvent
          ? (userOpEvent.args as any).actualGasCost.toString()
          : txReceipt?.gasUsed.toString();

        const l2GasUsed = txReceipt?.gasUsed;
        const l1GasUsed = (txReceipt as any).l1GasUsed || "-";
        const latencyMs = Number(block?.timestamp) * 1000 - txStart;
        const latencyElapsed = latencyMs / 1000;

        // Return TransactionMetrics for transaction
        return {
          type: "transaction",
          latency: latencyElapsed.toFixed(2),
          actualUserOpGas: actualGasUsed,
          l1Gas: l1GasUsed.toString(),
          l2Gas: l2GasUsed?.toString() || "--",
          txHash: hash as string,
          totalTxFee: formatEther(BigInt(actualGasCost)),
        };
      } catch (e) {
        console.error("Error in Gelato mutation:", e);
        // Return TransactionMetrics for error case
        return {
          type: "transaction",
          latency: "--",
          actualUserOpGas: "--",
          l1Gas: "--",
          l2Gas: "--",
          txHash: "--",
          totalTxFee: "--",
        };
      }
    },
  });

  return {
    useGelatoMutation,
    usePrivyMutation,
  };
};
