import { expect } from "chai";
import { ethers, upgrades } from "hardhat";

describe("Test DutchAuction contract", function () {
  let dutchAuction: any;
  let pokeToken: any;
  let swiToken: any;
  let owner: any;
  let seller: any;
  let buyer: any;

  beforeEach(async function () {
    [owner, seller, buyer] = await ethers.getSigners();

    const poke = await ethers.getContractFactory("Poke", owner);
    pokeToken = await upgrades.deployProxy(poke, [""], { kind: "uups" });
    await pokeToken.waitForDeployment();

    const swi = await ethers.getContractFactory("Swi", owner);
    swiToken = await upgrades.deployProxy(swi, [""], { kind: "uups" });
    await swiToken.waitForDeployment();

    const dutchAuctionContract = await ethers.getContractFactory(
      "DutchAuction"
    );
    dutchAuction = await upgrades.deployProxy(
      dutchAuctionContract,
      [owner.address, seller.address],
      { kind: "uups" }
    );
    await dutchAuction.waitForDeployment();

    const MINTER_ROLE = await pokeToken.MINTER_ROLE();
    await pokeToken.grantRole(MINTER_ROLE, owner.address);

    const MINTER_ROLE_SWI = await swiToken.MINTER_ROLE();
    await swiToken.grantRole(MINTER_ROLE_SWI, owner.address);
  });

  it("Should set starting price, discount rate, nft id, start at, expires at, seller, nft contract", async function () {
    await dutchAuction.connect(seller).setStartingPrice(1000);
    expect(await dutchAuction.startingPrice()).to.equal(1000);
    await dutchAuction.connect(seller).setDiscountRate(10);
    expect(await dutchAuction.discountRate()).to.equal(10);
    await dutchAuction.setNftId(1);
    expect(await dutchAuction.nftId()).to.equal(1);
    const startAt = Math.floor(Date.now() / 1000);
    await dutchAuction.setStartAt(startAt);
    expect(await dutchAuction.startAt()).to.equal(startAt);
    const expiresAt = startAt + 7 * 24 * 60 * 60;
    await dutchAuction.setExpiresAt(expiresAt);
    expect(await dutchAuction.expiresAt()).to.equal(expiresAt);
    await dutchAuction.connect(seller).setSeller(seller.address);
    expect(await dutchAuction.seller()).to.equal(seller.address);
    await dutchAuction.setNFT(pokeToken.target);
    expect(await dutchAuction.nftContract()).to.equal(pokeToken.target);
  });

  it("Should fail to buy if auction expired", async function () {
    const startAt = Math.floor(Date.now() / 1000) - 10;
    const expiresAt = startAt + 5;
    await dutchAuction.setStartAt(startAt);
    await dutchAuction.setExpiresAt(expiresAt);
    await ethers.provider.send("evm_increaseTime", [10]);
    await expect(
      dutchAuction
        .connect(buyer)
        .buy(
          { collection: pokeToken.target, tokenType: 0, amount: 1 },
          { value: 1000 }
        )
    ).to.be.revertedWithCustomError(dutchAuction, "AuctionExpired");
  });

  it("Should get current price successfully", async function () {
    await dutchAuction.connect(seller).setStartingPrice(1000);
    await dutchAuction.connect(seller).setDiscountRate(10);
    const startAt = Math.floor(Date.now() / 1000) - 10; // started 10 seconds ago
    await dutchAuction.setStartAt(startAt);
    const currentPrice = await dutchAuction.getPrice();
    expect(currentPrice).to.not.equal(900);
  });

  async function setupAuction() {
    await dutchAuction.connect(seller).setStartingPrice(1000);
    await dutchAuction.connect(seller).setDiscountRate(0);
    const start = Math.floor(Date.now() / 1000);
    await dutchAuction.connect(seller).setStartAt(start);
    await dutchAuction.connect(seller).setExpiresAt(start + 3600);
    await dutchAuction.connect(seller).setNftId(1);
  }

  // -------------------------------------------------------------------
  // BUY TESTCASES
  // -------------------------------------------------------------------

  it("BUY: revert AuctionExpired", async function () {
    const start = Math.floor(Date.now() / 1000) - 1000;
    await dutchAuction.setStartAt(start);
    await dutchAuction.setExpiresAt(start + 1);

    await ethers.provider.send("evm_increaseTime", [2000]);

    await expect(
      dutchAuction
        .connect(buyer)
        .buy(
          { collection: pokeToken.target, tokenType: 0, amount: 1 },
          { value: 1000 }
        )
    ).to.be.revertedWithCustomError(dutchAuction, "AuctionExpired");
  });

  it("BUY: revert AlreadySold", async function () {
    await setupAuction();
    await dutchAuction.setNFT(pokeToken.target);
    await pokeToken.connect(owner).mintTo(await dutchAuction.getAddress(), "A");

    const deal = { collection: pokeToken.target, tokenType: 0, amount: 1 };
    await dutchAuction.connect(buyer).buy(deal, { value: 1000 });

    await expect(
      dutchAuction.connect(buyer).buy(deal, { value: 1000 })
    ).to.be.revertedWithCustomError(dutchAuction, "AlreadySold");
  });

  it("BUY: revert InsufficientFunds", async function () {
    await setupAuction();
    await dutchAuction.setNFT(pokeToken.target);
    await pokeToken.connect(owner).mintTo(await dutchAuction.getAddress(), "A");

    const deal = { collection: pokeToken.target, tokenType: 0, amount: 1 };

    await expect(
      dutchAuction.connect(buyer).buy(deal, { value: 999 })
    ).to.be.revertedWithCustomError(dutchAuction, "InsufficientFunds");
  });

  it("BUY: success (tokenType = POKE)", async function () {
    await setupAuction();
    await dutchAuction.setNFT(pokeToken.target);
    await pokeToken.connect(owner).mintTo(await dutchAuction.getAddress(), "A");

    const deal = { collection: pokeToken.target, tokenType: 0, amount: 1 };
    const price = await dutchAuction.getPrice();

    await expect(
      dutchAuction.connect(buyer).buy(deal, { value: price })
    ).to.emit(dutchAuction, "NFTPurchased");
  });

  it("BUY: success + refund", async function () {
    await setupAuction();
    await dutchAuction.setNFT(pokeToken.target);
    await pokeToken.connect(owner).mintTo(await dutchAuction.getAddress(), "A");

    const deal = { collection: pokeToken.target, tokenType: 0, amount: 1 };
    const price = await dutchAuction.getPrice();

    await expect(
      dutchAuction.connect(buyer).buy(deal, { value: price + 500n })
    ).to.emit(dutchAuction, "NFTPurchased");
  });

  it("BUY: tokenType = SWI", async function () {
    await setupAuction();
    await dutchAuction.setNFT(swiToken.target);
    await swiToken
      .connect(owner)
      .mintTo(await dutchAuction.getAddress(), 1, 10, "X", "0x");

    const deal = { collection: swiToken.target, tokenType: 1, amount: 10 };
    const price = await dutchAuction.getPrice();

    await dutchAuction.connect(buyer).buy(deal, { value: price });
  });

  // -------------------------------------------------------------------
  // WITHDRAW TESTCASES
  // -------------------------------------------------------------------

  it("WITHDRAW: revert NotSeller", async function () {
    await setupAuction();
    await dutchAuction.setNFT(pokeToken.target);
    await pokeToken.connect(owner).mintTo(await dutchAuction.getAddress(), "A");

    const deal = { collection: pokeToken.target, tokenType: 0, amount: 1 };

    await expect(
      dutchAuction.connect(buyer).withdraw(deal)
    ).to.be.revertedWithCustomError(dutchAuction, "NotSeller");
  });

  it("WITHDRAW: revert AuctionNotExpired", async function () {
    await setupAuction();
    await dutchAuction.setNFT(pokeToken.target);
    await pokeToken.connect(owner).mintTo(await dutchAuction.getAddress(), "A");

    const deal = { collection: pokeToken.target, tokenType: 0, amount: 1 };

    await expect(
      dutchAuction.connect(seller).withdraw(deal)
    ).to.be.revertedWithCustomError(dutchAuction, "AuctionNotExpired");
  });

  it("WITHDRAW: success (POKE)", async function () {
    await setupAuction();
    await dutchAuction.setNFT(pokeToken.target);
    await pokeToken.connect(owner).mintTo(await dutchAuction.getAddress(), "A");

    const deal = { collection: pokeToken.target, tokenType: 0, amount: 1 };

    // Fast forward time past expiry
    await ethers.provider.send("evm_increaseTime", [3700]); // More than 3600 seconds
    await ethers.provider.send("evm_mine");

    // Now withdraw should succeed
    await expect(dutchAuction.connect(seller).withdraw(deal))
      .to.emit(dutchAuction, "WithdrawUpdated")
      .withArgs(seller.address, 1);
  });

  it("WITHDRAW: success (SWI)", async function () {
    await setupAuction();
    await dutchAuction.setNFT(swiToken.target);
    await swiToken
      .connect(owner)
      .mintTo(await dutchAuction.getAddress(), 1, 5, "X", "0x");

    const deal = { collection: swiToken.target, tokenType: 1, amount: 5 };

    await ethers.provider.send("evm_increaseTime", [3700]);
    await ethers.provider.send("evm_mine");

    await dutchAuction.connect(seller).withdraw(deal);
  });
});
