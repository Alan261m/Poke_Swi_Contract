import { ethers, upgrades } from "hardhat";

async function main() {
  const [owner] = await ethers.getSigners();
  const sellerAddr = new ethers.Wallet(process.env.SELLER_MARKETPLACE!).address;

  const englishAuctionContract = await ethers.getContractFactory(
    "EnglishAuction",
    owner
  );

  const englishAuction = await upgrades.deployProxy(
    englishAuctionContract,
    [owner.address, sellerAddr],
    {
      kind: "uups",
    }
  );
  await englishAuction.waitForDeployment();

  console.log("English Auction:", await englishAuction.getAddress());
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
