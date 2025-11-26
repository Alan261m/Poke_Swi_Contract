export async function signOrder(
  order: any,
  signerWallet: any,
  payAndMint: any
) {
  const { chainId } = await signerWallet.provider.getNetwork();

  const domain = {
    name: "PayAndMint",
    version: "1",
    chainId,
    verifyingContract: await payAndMint.getAddress(),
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

  return signerWallet.signTypedData(domain, types, order);
}
