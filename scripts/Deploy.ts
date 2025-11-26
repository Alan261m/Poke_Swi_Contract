import { ethers, upgrades } from "hardhat";

async function main() {
  const [owner] = await ethers.getSigners();
  const signerAddr = new ethers.Wallet(process.env.SIGNER_PRIVATE_KEY!).address;
  const treasuryAddr = process.env.TREASURY_ADDRESS ?? owner.address;
  const sellerAddr = new ethers.Wallet(process.env.SELLER_MARKETPLACE!).address;

  const seaContract = await ethers.getContractFactory("SeaMarketplace", owner);
  const seaMarketplace = await upgrades.deployProxy(
    seaContract,
    [owner.address, sellerAddr],
    {
      kind: "uups",
    }
  );
  await seaMarketplace.waitForDeployment();

  // const payFactory = await ethers.getContractFactory("PayAndMint", owner);
  // const pay = await upgrades.deployProxy(payFactory, [owner.address], {
//   kind: "uups",
  // });
  // await pay.waitForDeployment();

  // await pay.waitForDeployment();
  // const payAddr = await pay.getAddress();
  // console.log("PayAndMint:", payAddr, "treasury:", treasuryAddr);

  // const poke = await ethers.getContractFactory("Poke", owner);
  // const pokeContract = await upgrades.deployProxy(poke, [""], {
  //   kind: "uups",
  // });
  // await pokeContract.waitForDeployment();

  // const swi = await ethers.getContractFactory("Swi", owner);
  // const swiContract = await upgrades.deployProxy(swi, [""], {
  //   kind: "uups",
  // });
  // await swiContract.waitForDeployment();

  // const signerRole = await pay.DEFAULT_SIGNER_ROLE();
  // const treasuryRole = await pay.DEFAULT_TREASURY_ROLE();

  // await (await pay.grantRole(signerRole, signerAddr)).wait();
  // await (await pay.grantRole(treasuryRole, treasuryAddr)).wait();

  // console.log("Poke:", await pokeContract.getAddress());
  // console.log("Swi:", await swiContract.getAddress());
  console.log("Sea Marketplace:", await seaMarketplace.getAddress());
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
