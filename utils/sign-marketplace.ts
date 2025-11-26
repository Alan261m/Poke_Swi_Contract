import { ethers } from "ethers";
async function main() {
  const provider = new ethers.JsonRpcProvider(process.env.SEPOLIA_RPC!);
  const seller = new ethers.Wallet(process.env.SELLER_MARKETPLACE!, provider);
  const { chainId } = await provider.getNetwork();

  const domain = {
    name: "SeaMarketplace",
    version: "1",
    chainId: Number(chainId),
    verifyingContract: process.env.MARKET_ADDRESS,
  };

  const types = {
    Confirmation: [
      { name: "seller", type: "address" },
      { name: "token", type: "address" },
      { name: "tokenId", type: "uint256" },
      { name: "amount", type: "uint256" },
      { name: "kind", type: "uint8" },
      { name: "price", type: "uint256" },
      { name: "nonce", type: "uint256" },
      { name: "deadline", type: "uint32" },
    ],
  };

  const value = {
    seller: await seller.getAddress(),
    token: "0x970908196007985E90924fe6cbEDa847149Df60F",
    tokenId: 7n,
    amount: 1n,
    kind: 0,
    price: 10n ** 16n, // to wei is 10000000000000000
    nonce: 7n,
    deadline: BigInt(Math.floor(Date.now() / 1000) + 10 * 3600),
  };

  const sig = await seller.signTypedData(domain, types, value);
  console.log("signature:", sig);
  console.log("Deadline:", value.deadline);
  console.log("Seller:", value.seller);
}

main().catch(console.error);
