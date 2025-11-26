import { ethers, upgrades } from "hardhat";

async function main() {
  const [owner] = await ethers.getSigners();
  const sellerAddr = new ethers.Wallet(process.env.SELLER_MARKETPLACE!).address;

  const dutchAuctionContract = await ethers.getContractFactory(
    "DutchAuction",
    owner
  );

  const dutchAuction = await upgrades.deployProxy(
    dutchAuctionContract,
    [owner.address, sellerAddr],
    {
      kind: "uups",
    }
  );
  await dutchAuction.waitForDeployment();

  console.log("English Auction:", await dutchAuction.getAddress());
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
