import { ethers } from "hardhat";

async function main() {
  const payAddr = process.env.CONTRACT_ADDRESS_PAYANDMINT!;
  const provider = new ethers.JsonRpcProvider(process.env.SEPOLIA_RPC!);
  const owner = new ethers.Wallet(process.env.PRIVATE_KEY!, provider);
  const buyer = new ethers.Wallet(process.env.SELLER_MARKETPLACE!, provider);
  const signer = new ethers.Wallet(process.env.SIGNER_PRIVATE_KEY!, provider);
  const uri =
    "ipfs://bafybeihmk6yabkzzpsjcjbroqc776cjs6m3vjez6dc7kglgxgulrpj2hny/mega-charizard.json";

  const { chainId } = await provider.getNetwork();
  const domain = {
    name: "PayAndMint",
    version: "1",
    chainId: Number(chainId),
    verifyingContract: payAddr,
  };

  const types = {
    Order: [
      { name: "buyer", type: "address" },
      { name: "tokenType", type: "uint8" },
      { name: "collection", type: "address" },
      { name: "tokenId", type: "uint256" },
      { name: "quantity", type: "uint256" },
      { name: "price", type: "uint256" },
      { name: "uriHash", type: "bytes32" },
      { name: "records", type: "bytes32" },
      { name: "nonce", type: "uint256" },
      { name: "deadline", type: "uint256" },
    ],
  };

  //seller current bal 0.195
  //buyer current bal 0.03

  const order = {
    buyer: await buyer.getAddress(),
    tokenType: 0,
    collection: "0x970908196007985E90924fe6cbEDa847149Df60F",
    tokenId: 9n,
    quantity: 1n,
    price: 10n ** 16n, //to wei is 10000000000000000
    uriHash: ethers.keccak256(ethers.toUtf8Bytes(uri)),
    records: ethers.ZeroHash,
    nonce: 9n,
    deadline: BigInt(Math.floor(Date.now() / 1000) + 10 * 3600),
  };

  const sig = await signer.signTypedData(domain, types, order);
  // const recovered = ethers.verifyTypedData(domain, types, order, sig);
  console.log("signature:", sig);

  // const payAbi = [
  //   "function DEFAULT_SIGNER_ROLE() view returns (bytes32)",
  //   "function hasRole(bytes32,address) view returns (bool)",
  //   "function domainSeparator() view returns (bytes32)",
  // ];
  // const pay = new ethers.Contract(payAddr, payAbi, provider);
  // const role = await pay.DEFAULT_SIGNER_ROLE();
  console.log("uri hash:", order.uriHash);
  console.log("records:", order.records);
  console.log("deadline:", order.deadline.toString());
}

main().catch(console.error);
