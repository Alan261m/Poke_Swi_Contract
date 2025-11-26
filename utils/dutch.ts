import { ethers } from "hardhat";

async function main() {
  //start time + now
  const currentTime = Math.floor(Date.now());
  const startAt = currentTime;
  const expiresTime = startAt + 7 * 24 * 60 * 60;

  //starting price 0.05
  const startingPrice = ethers.parseEther("0.05");
  //reverse price 0.01
  const reversePrice = ethers.parseEther("0.01");
  //discount rate = (starting - reverse ) / duration
  const discountRate =
    (startingPrice - reversePrice) / BigInt(expiresTime - startAt);

  console.log(
    "Discount rate:",
    ethers.formatEther(discountRate),
    "ETH per second"
  );
  console.log("Start at:", startAt);
  console.log("Expires at:", expiresTime);
  console.log("Starting price:", ethers.formatEther(startingPrice), "ETH");
  console.log("Reverse price:", ethers.formatEther(reversePrice), "ETH");
  console.log("current time:", currentTime);
}

main().catch(console.error);
