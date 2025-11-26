// TypeScript
import { expect } from "chai";
import { ethers, upgrades } from "hardhat";

describe("SeaMarketplace Contract", function () {
  let market: any;
  let poke: any;
  let swi: any;
  let deployer: any;
  let seller: any;
  let buyer: any;
  let feeGuy: any;

  const TokenType = {
    POKE: 0,
    SWI: 1,
  };

  const buildDomain = (verifyingContract: string, chainId: number) => ({
    name: "SeaMarketplace",
    version: "1",
    chainId,
    verifyingContract,
  });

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

  async function signConfirmation(
    signer: any,
    conf: {
      seller: string;
      token: string;
      tokenId: bigint;
      amount: bigint;
      kind: number;
      price: bigint;
      nonce: bigint;
      deadline: number;
    },
    domain: any
  ) {
    return signer.signTypedData(domain, types, conf);
  }

  beforeEach(async function () {
    [deployer, seller, buyer, feeGuy] = await ethers.getSigners();

    const marketContract = await ethers.getContractFactory(
      "SeaMarketplace",
      deployer
    );
    market = await upgrades.deployProxy(
      marketContract,
      [deployer.address, seller.address],
      {
        kind: "uups",
        initializer: "initialize",
      }
    );
    await market.waitForDeployment();

    const pokeContract = await ethers.getContractFactory("Poke", deployer);
    poke = await upgrades.deployProxy(pokeContract, [""], {
      kind: "uups",
    });
    await poke.waitForDeployment();
    const pokeMinter = await poke.MINTER_ROLE();
    await poke.grantRole(pokeMinter, deployer.address);
    await poke.mintTo(seller.address, "uri-1");
    await poke
      .connect(seller)
      .setApprovalForAll(await market.getAddress(), true);

    const swiContract = await ethers.getContractFactory("Swi", deployer);
    swi = await upgrades.deployProxy(swiContract, [""], { kind: "uups" });
    await swi.waitForDeployment();
    const swiMinter = await swi.MINTER_ROLE();
    await swi.grantRole(swiMinter, deployer.address);
    await swi.mintTo(seller.address, 1n, 1n, "swi-uri-1", "0x");
    await swi
      .connect(seller)
      .setApprovalForAll(await market.getAddress(), true);
  });

  it("should have correct admin role assigned", async () => {
    const defaultAdminRole = await market.DEFAULT_ADMIN_ROLE();
    expect(await market.hasRole(defaultAdminRole, deployer.address)).to.equal(
      true
    );
  });

  it("allows admin to set feeRecipient & feeBps; rejects non-admin", async () => {
    const defaultAdminRole = await market.DEFAULT_ADMIN_ROLE();

    await expect(market.connect(deployer).setFeeRecipient(feeGuy.address)).to
      .not.be.reverted;
    await expect(market.connect(deployer).setFeeBps(250)).to.not.be.reverted;

    await expect(market.connect(buyer).setFeeRecipient(buyer.address))
      .to.be.revertedWithCustomError(market, "AccessControlUnauthorizedAccount")
      .withArgs(buyer.address, defaultAdminRole);

    await expect(market.connect(buyer).setFeeBps(100))
      .to.be.revertedWithCustomError(market, "AccessControlUnauthorizedAccount")
      .withArgs(buyer.address, defaultAdminRole);
  });

  it("fulfill ERC721 success, seller-pays fee", async () => {
    const feeBps = 250n;
    await market.connect(deployer).setFeeRecipient(feeGuy.address);
    await market.connect(deployer).setFeeBps(Number(feeBps));

    const tokenId = 1n;
    const amount = 1n;
    const price = ethers.parseEther("1");
    const nonce = 1n;
    const fee = (price * feeBps) / 10_000n;
    const toSeller = price - fee;

    const { chainId } = await ethers.provider.getNetwork();
    const domain = buildDomain(await market.getAddress(), Number(chainId));

    const conf = {
      seller: seller.address,
      token: await poke.getAddress(),
      tokenId,
      amount,
      kind: TokenType.POKE,
      price,
      nonce,
      deadline: Math.floor(Date.now() / 1000) + 3600,
    };

    const sig = await signConfirmation(seller, conf, domain);

    const sellerBalBefore = await ethers.provider.getBalance(seller.address);
    const feeBalBefore = await ethers.provider.getBalance(feeGuy.address);

    const tx = await market
      .connect(buyer)
      .fulfill(conf, sig, { value: conf.price });

    await expect(tx)
      .to.emit(market, "Purchased")
      .withArgs(
        seller.address,
        buyer.address,
        await poke.getAddress(),
        TokenType.POKE,
        tokenId,
        amount,
        price,
        nonce
      );

    expect(await poke.ownerOf(tokenId)).to.equal(buyer.address);

    const sellerBalAfter = await ethers.provider.getBalance(seller.address);
    const feeBalAfter = await ethers.provider.getBalance(feeGuy.address);

    expect(sellerBalAfter - sellerBalBefore).to.equal(toSeller);
    expect(feeBalAfter - feeBalBefore).to.equal(fee);
  });

  it("prevents replay of the same confirmation nonce", async () => {
    await market.connect(deployer).setFeeRecipient(feeGuy.address);
    await market.connect(deployer).setFeeBps(100);

    const tokenId = 1n;
    const amount = 1n;
    const price = ethers.parseEther("0.01");
    const nonce = 42n;

    const { chainId } = await ethers.provider.getNetwork();
    const domain = buildDomain(await market.getAddress(), Number(chainId));

    const conf = {
      seller: seller.address,
      token: await poke.getAddress(),
      tokenId,
      amount,
      kind: TokenType.POKE,
      price,
      nonce,
      deadline: Math.floor(Date.now() / 1000) + 3600,
    };

    const sig = await signConfirmation(seller, conf, domain);

    await expect(
      market.connect(buyer).fulfill(conf, sig, { value: conf.price })
    ).to.not.be.reverted;

    await expect(
      market.connect(buyer).fulfill(conf, sig, { value: conf.price })
    )
      .to.be.revertedWithCustomError(market, "NonceUsed")
      .withArgs(nonce);
  });

  //revert on bad price
  it("reverts if sent value does not match price", async () => {
    await market.connect(deployer).setFeeRecipient(feeGuy.address);
    await market.connect(deployer).setFeeBps(100);

    const tokenId = 1n;
    const amount = 1n;
    const price = ethers.parseEther("0.05");
    const nonce = 7n;

    const { chainId } = await ethers.provider.getNetwork();
    const domain = buildDomain(await market.getAddress(), Number(chainId));

    const conf = {
      seller: seller.address,
      token: await poke.getAddress(),
      tokenId,
      amount,
      kind: TokenType.POKE,
      price,
      nonce,
      deadline: Math.floor(Date.now() / 1000) + 3600,
    };

    const sig = await signConfirmation(seller, conf, domain);

    await expect(
      market
        .connect(buyer)
        .fulfill(conf, sig, { value: ethers.parseEther("0.01") })
    ).to.be.revertedWithCustomError(market, "BadPrice");
  });

  //revert on expired deadline
  it("reverts if confirmation is expired", async () => {
    await market.connect(deployer).setFeeRecipient(feeGuy.address);
    await market.connect(deployer).setFeeBps(100);

    const tokenId = 1n;
    const amount = 1n;
    const price = ethers.parseEther("0.05");
    const nonce = 8n;
    const { chainId } = await ethers.provider.getNetwork();
    const domain = buildDomain(await market.getAddress(), Number(chainId));

    const conf = {
      seller: seller.address,
      token: await poke.getAddress(),
      tokenId,
      amount,
      kind: TokenType.POKE,
      price,
      nonce,
      deadline: Math.floor(Date.now() / 1000) - 10,
    };
    const sig = await signConfirmation(seller, conf, domain);

    await expect(
      market.connect(buyer).fulfill(conf, sig, { value: conf.price })
    ).to.be.revertedWithCustomError(market, "ConfirmationExpired");
  });

  //revert when bad signer
  it("reverts if signature is invalid", async () => {
    await market.connect(deployer).setFeeRecipient(feeGuy.address);
    await market.connect(deployer).setFeeBps(100);

    const tokenId = 1n;
    const amount = 1n;
    const price = ethers.parseEther("0.05");
    const nonce = 9n;
    const { chainId } = await ethers.provider.getNetwork();
    const domain = buildDomain(await market.getAddress(), Number(chainId));

    const conf = {
      seller: seller.address,
      token: await poke.getAddress(),
      tokenId,
      amount,
      kind: TokenType.POKE,
      price,
      nonce,
      deadline: Math.floor(Date.now() / 1000) + 3600,
    };
    // Sign with buyer instead of seller to produce invalid signature
    const sig = await signConfirmation(buyer, conf, domain);

    await expect(
      market.connect(buyer).fulfill(conf, sig, { value: conf.price })
    ).to.be.revertedWithCustomError(market, "BadSigner");
  });

  //revert case not approve on invalid kind
  it("fulfill POKE fail, invalid kind", async () => {
    const tokenId = 1n;
    const amount = 1n;
    const price = ethers.parseEther("1");
    const nonce = 1n;

    const { chainId } = await ethers.provider.getNetwork();
    const domain = buildDomain(await market.getAddress(), Number(chainId));

    const conf = {
      seller: seller.address,
      token: await poke.getAddress(),
      tokenId,
      amount,
      kind: 2,
      price,
      nonce,
      deadline: Math.floor(Date.now() / 1000) + 3600,
    };

    const sig = await signConfirmation(seller, conf, domain);
    await expect(
      market.connect(buyer).fulfill(conf, sig, { value: conf.price })
    ).to.be.revertedWithCustomError(market, "NotApproved");
  });

  it("fulfill SWI success, seller-pays fee", async () => {
    const feeBps = 250n;
    await market.connect(deployer).setFeeRecipient(feeGuy.address);
    await market.connect(deployer).setFeeBps(Number(feeBps));

    const tokenId = 1n;
    const amount = 1n;
    const price = ethers.parseEther("1");
    const nonce = 1n;
    const fee = (price * feeBps) / 10_000n;
    const toSeller = price - fee;

    const { chainId } = await ethers.provider.getNetwork();
    const domain = buildDomain(await market.getAddress(), Number(chainId));

    const conf = {
      seller: seller.address,
      token: await swi.getAddress(),
      tokenId,
      amount,
      kind: TokenType.SWI,
      price,
      nonce,
      deadline: Math.floor(Date.now() / 1000) + 3600,
    };

    const sig = await signConfirmation(seller, conf, domain);

    const sellerBalBefore = await ethers.provider.getBalance(seller.address);
    const feeBalBefore = await ethers.provider.getBalance(feeGuy.address);

    const tx = await market
      .connect(buyer)
      .fulfill(conf, sig, { value: conf.price });

    await expect(tx)
      .to.emit(market, "Purchased")
      .withArgs(
        seller.address,
        buyer.address,
        await swi.getAddress(),
        TokenType.SWI,
        tokenId,
        amount,
        price,
        nonce
      );

    expect(await swi.balanceOf(buyer.address, tokenId)).to.equal(amount);
    expect(await swi.balanceOf(seller.address, tokenId)).to.equal(0n);

    const sellerBalAfter = await ethers.provider.getBalance(seller.address);
    const feeBalAfter = await ethers.provider.getBalance(feeGuy.address);

    expect(sellerBalAfter - sellerBalBefore).to.equal(toSeller);
    expect(feeBalAfter - feeBalBefore).to.equal(fee);
  });

  it("should cancel order", async () => {
    const nonce = 100n;

    const marketContract = await ethers.getContractFactory(
      "SeaMarketplace",
      deployer
    );
    market = await upgrades.deployProxy(
      marketContract,
      [deployer.address, seller.address],
      {
        kind: "uups",
        initializer: "initialize",
      }
    );
    await market.waitForDeployment();

    await expect(market.connect(seller).cancelOrder(nonce)).to.not.be.reverted;
  });
});
