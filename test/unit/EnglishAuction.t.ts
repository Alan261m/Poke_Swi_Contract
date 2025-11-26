import { expect } from "chai";
import { ethers, upgrades } from "hardhat";

describe("Test EnglishAuction contract", function () {
  let englishAuction: any;
  let pokeToken: any;
  let swiToken: any;
  let owner: any;
  let seller: any;
  let buyer1: any;
  let buyer2: any;

  beforeEach(async function () {
    [owner, seller, buyer1, buyer2] = await ethers.getSigners();

    const poke = await ethers.getContractFactory("Poke", owner);
    pokeToken = await upgrades.deployProxy(poke, [""], { kind: "uups" });
    await pokeToken.waitForDeployment();

    const swi = await ethers.getContractFactory("Swi", owner);
    swiToken = await upgrades.deployProxy(swi, [""], { kind: "uups" });
    await swiToken.waitForDeployment();

    const englishAuctionContract = await ethers.getContractFactory(
      "EnglishAuction"
    );
    englishAuction = await upgrades.deployProxy(
      englishAuctionContract,
      [owner.address, seller.address],
      { kind: "uups" }
    );
    await englishAuction.waitForDeployment();

    const MINTER_ROLE = await pokeToken.MINTER_ROLE();
    await pokeToken.grantRole(MINTER_ROLE, owner.address);

    const MINTER_ROLE_SWI = await swiToken.MINTER_ROLE();
    await swiToken.grantRole(MINTER_ROLE_SWI, owner.address);
  });

  async function setupAuction() {
    const latestBlock = await ethers.provider.getBlock("latest");
    const currentTime = latestBlock!.timestamp;

    await pokeToken
      .connect(owner)
      .mintTo(await englishAuction.getAddress(), "test-uri");

    await englishAuction.setNFT(pokeToken.target);
    await englishAuction.setNFTId(1);
    await englishAuction.setAmount(1);
    await englishAuction.setStartingPrice(ethers.parseEther("1"));
    await englishAuction.setMinBidIncrement(ethers.parseEther("0.1"));

    await englishAuction.setStartAt(currentTime);
    await englishAuction.setExpiresAt(currentTime + 3600);
  }

  describe("placeBid", function () {
    it("SUCCESS: Place first bid at starting price", async function () {
      await setupAuction();

      await expect(
        englishAuction
          .connect(buyer1)
          .placeBid({ value: ethers.parseEther("1") })
      )
        .to.emit(englishAuction, "BidPlaced")
        .withArgs(buyer1.address, ethers.parseEther("1"));

      expect(await englishAuction.highestBid()).to.equal(
        ethers.parseEther("1")
      );
      expect(await englishAuction.highestBidder()).to.equal(buyer1.address);
    });

    it("SUCCESS: Place higher bid", async function () {
      await setupAuction();

      await englishAuction
        .connect(buyer1)
        .placeBid({ value: ethers.parseEther("1") });

      await expect(
        englishAuction
          .connect(buyer2)
          .placeBid({ value: ethers.parseEther("1.2") })
      )
        .to.emit(englishAuction, "BidPlaced")
        .withArgs(buyer2.address, ethers.parseEther("1.2"));

      expect(await englishAuction.highestBid()).to.equal(
        ethers.parseEther("1.2")
      );
      expect(await englishAuction.highestBidder()).to.equal(buyer2.address);
    });

    it("SUCCESS: Same bidder increases their bid", async function () {
      await setupAuction();

      await englishAuction
        .connect(buyer1)
        .placeBid({ value: ethers.parseEther("1") });

      await englishAuction
        .connect(buyer1)
        .placeBid({ value: ethers.parseEther("0.5") });

      expect(await englishAuction.highestBid()).to.equal(
        ethers.parseEther("1.5")
      );
      expect(await englishAuction.bids(buyer1.address)).to.equal(
        ethers.parseEther("1.5")
      );
    });

    it("FAIL: Auction not started", async function () {
      await setupAuction();

      const futureStart = Math.floor(Date.now() / 1000) + 1000;
      await englishAuction.setStartAt(futureStart);

      await expect(
        englishAuction
          .connect(buyer1)
          .placeBid({ value: ethers.parseEther("1") })
      ).to.be.revertedWithCustomError(englishAuction, "AuctionNotStarted");
    });

    it("FAIL: Auction already ended (time)", async function () {
      await setupAuction();

      await ethers.provider.send("evm_increaseTime", [3601]);
      await ethers.provider.send("evm_mine");

      await expect(
        englishAuction
          .connect(buyer1)
          .placeBid({ value: ethers.parseEther("1") })
      ).to.be.revertedWithCustomError(englishAuction, "AuctionAlreadyEnded");
    });

    it("FAIL: Bid below starting price", async function () {
      await setupAuction();

      await ethers.provider.send("evm_mine");

      await expect(
        englishAuction
          .connect(buyer1)
          .placeBid({ value: ethers.parseEther("0.5") })
      ).to.be.revertedWithCustomError(englishAuction, "BidTooLow");
    });

    it("FAIL: Bid not higher than highest + increment", async function () {
      await setupAuction();

      await englishAuction
        .connect(buyer1)
        .placeBid({ value: ethers.parseEther("1") });

      await expect(
        englishAuction
          .connect(buyer2)
          .placeBid({ value: ethers.parseEther("1.05") })
      ).to.be.revertedWithCustomError(englishAuction, "BidTooLow");
    });
  });

  describe("withdrawBid", function () {
    it("SUCCESS: Non-highest bidder withdraws", async function () {
      await setupAuction();

      await englishAuction
        .connect(buyer1)
        .placeBid({ value: ethers.parseEther("1") });

      await englishAuction
        .connect(buyer2)
        .placeBid({ value: ethers.parseEther("1.2") });

      const balanceBefore = await ethers.provider.getBalance(buyer1.address);

      await expect(englishAuction.connect(buyer1).withdrawBid())
        .to.emit(englishAuction, "BidWithdrawn")
        .withArgs(buyer1.address, ethers.parseEther("1"));

      const balanceAfter = await ethers.provider.getBalance(buyer1.address);
      expect(balanceAfter).to.be.gt(balanceBefore);

      expect(await englishAuction.bids(buyer1.address)).to.equal(0);
    });

    it("FAIL: Highest bidder cannot withdraw", async function () {
      await setupAuction();

      await englishAuction
        .connect(buyer1)
        .placeBid({ value: ethers.parseEther("1") });

      await expect(
        englishAuction.connect(buyer1).withdrawBid()
      ).to.be.revertedWithCustomError(englishAuction, "NotHighestBidder");
    });

    it("FAIL: No bid to withdraw", async function () {
      await setupAuction();

      await expect(
        englishAuction.connect(buyer1).withdrawBid()
      ).to.be.revertedWithCustomError(englishAuction, "BidTooLow");
    });
  });

  describe("endAuction", function () {
    it("SUCCESS: End auction with bids (POKE)", async function () {
      await setupAuction();

      await englishAuction
        .connect(buyer1)
        .placeBid({ value: ethers.parseEther("1") });
      await englishAuction
        .connect(buyer2)
        .placeBid({ value: ethers.parseEther("1.5") });

      await ethers.provider.send("evm_increaseTime", [3700]);
      await ethers.provider.send("evm_mine");

      const sellerBalanceBefore = await ethers.provider.getBalance(
        seller.address
      );

      const deal = { collection: pokeToken.target, tokenType: 0, amount: 1 };

      await expect(englishAuction.connect(buyer1).endAuction(deal))
        .to.emit(englishAuction, "AuctionEnded")
        .withArgs(buyer2.address, ethers.parseEther("1.5"));

      expect(await pokeToken.ownerOf(1)).to.equal(buyer2.address);

      const sellerBalanceAfter = await ethers.provider.getBalance(
        seller.address
      );
      expect(sellerBalanceAfter).to.equal(
        sellerBalanceBefore + ethers.parseEther("1.5")
      );

      expect(await englishAuction.ended()).to.be.true;
    });

    it("SUCCESS: End auction without bids", async function () {
      await setupAuction();

      await ethers.provider.send("evm_increaseTime", [3601]);
      await ethers.provider.send("evm_mine");

      const deal = { collection: pokeToken.target, tokenType: 0, amount: 1 };

      await expect(englishAuction.connect(seller).endAuction(deal)).to.emit(
        englishAuction,
        "NFTWithdrawn"
      );

      expect(await englishAuction.ended()).to.be.true;
    });

    it("FAIL: Auction still active", async function () {
      await setupAuction();

      const deal = { collection: pokeToken.target, tokenType: 0, amount: 1 };

      await expect(
        englishAuction.connect(buyer1).endAuction(deal)
      ).to.be.revertedWithCustomError(englishAuction, "AuctionStillActive");
    });

    it("FAIL: Already ended", async function () {
      await setupAuction();

      await englishAuction
        .connect(buyer1)
        .placeBid({ value: ethers.parseEther("1") });

      await ethers.provider.send("evm_increaseTime", [3601]);
      await ethers.provider.send("evm_mine");

      const deal = { collection: pokeToken.target, tokenType: 0, amount: 1 };

      await englishAuction.connect(buyer1).endAuction(deal);

      await expect(
        englishAuction.connect(buyer1).endAuction(deal)
      ).to.be.revertedWithCustomError(englishAuction, "AlreadyEnded");
    });
  });

  describe("withdrawNFT", function () {
    it("SUCCESS: Seller withdraws NFT when no bids", async function () {
      await setupAuction();

      await ethers.provider.send("evm_increaseTime", [3601]);
      await ethers.provider.send("evm_mine");

      const deal = { collection: pokeToken.target, tokenType: 0, amount: 1 };

      await expect(englishAuction.connect(seller).withdrawNFT(deal))
        .to.emit(englishAuction, "NFTWithdrawn")
        .withArgs(seller.address);

      expect(await pokeToken.ownerOf(1)).to.equal(seller.address);
      expect(await englishAuction.ended()).to.be.true;
    });

    it("FAIL: Not seller", async function () {
      await setupAuction();

      await ethers.provider.send("evm_increaseTime", [3700]);
      await ethers.provider.send("evm_mine");

      const deal = { collection: pokeToken.target, tokenType: 0, amount: 1 };

      await expect(
        englishAuction.connect(buyer1).withdrawNFT(deal)
      ).to.be.revertedWithCustomError(englishAuction, "NotSeller");
    });

    it("FAIL: Auction still active", async function () {
      await setupAuction();

      const deal = { collection: pokeToken.target, tokenType: 0, amount: 1 };

      await expect(
        englishAuction.connect(seller).withdrawNFT(deal)
      ).to.be.revertedWithCustomError(englishAuction, "AuctionStillActive");
    });

    it("FAIL: Cannot withdraw when there are bids", async function () {
      await setupAuction();

      await englishAuction
        .connect(buyer1)
        .placeBid({ value: ethers.parseEther("1") });

      await ethers.provider.send("evm_increaseTime", [3601]);
      await ethers.provider.send("evm_mine");

      const deal = { collection: pokeToken.target, tokenType: 0, amount: 1 };

      await expect(
        englishAuction.connect(seller).withdrawNFT(deal)
      ).to.be.revertedWithCustomError(englishAuction, "NoBids");
    });

    it("FAIL: Already ended", async function () {
      await setupAuction();

      await ethers.provider.send("evm_increaseTime", [3601]);
      await ethers.provider.send("evm_mine");

      const deal = { collection: pokeToken.target, tokenType: 0, amount: 1 };

      await englishAuction.connect(seller).withdrawNFT(deal);

      await expect(
        englishAuction.connect(seller).withdrawNFT(deal)
      ).to.be.revertedWithCustomError(englishAuction, "AlreadyEnded");
    });
  });
});
