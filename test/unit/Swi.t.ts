import { expect } from "chai";
import { ethers, upgrades } from "hardhat";
import { signOrder } from "../../utils/utils";

describe("Unit tests for Swi contract (with PayAndMint)", function () {
  let owner: any;
  let buyer: any;
  let payAndMint: any;
  let signer: any;
  let swi: any;

  beforeEach(async () => {
    [owner, buyer, signer] = await ethers.getSigners();

    const Swi = await ethers.getContractFactory("Swi", owner);
    swi = await upgrades.deployProxy(Swi, [owner.address, ""], {
      kind: "uups",
    });

    await swi.waitForDeployment();

    const PayAndMint = await ethers.getContractFactory("PayAndMint", owner);
    payAndMint = await upgrades.deployProxy(PayAndMint, [owner.address], {
      kind: "uups",
    });

    await payAndMint.waitForDeployment();

    const payAndMintAddr = await payAndMint.getAddress();
    const minterRole = await swi.MINTER_ROLE();
    await swi.grantRole(minterRole, payAndMintAddr);
  });

  it("Should have correct roles assigned", async function () {
    const defaultAdminRole = await swi.DEFAULT_ADMIN_ROLE();
    const minterRole = await swi.MINTER_ROLE();

    expect(await swi.hasRole(defaultAdminRole, owner.address)).to.be.true;
    expect(await swi.hasRole(minterRole, owner.address)).to.be.true;
  });

  it("Should revert when non-minter tries to mint", async function () {
    await expect(
      swi.connect(buyer).mintTo(buyer.address, 1, 1, "ipfs://swi/token1", "0x")
    )
      .to.be.revertedWithCustomError(swi, "AccessControlUnauthorizedAccount")
      .withArgs(buyer.address, await swi.MINTER_ROLE());
  });

  it("Admin can upgrade Swi to V2", async function () {
    const proxyAddress = await swi.getAddress();
    const SwiV2 = await ethers.getContractFactory("SwiV2", owner);
    const upgraded = await upgrades.upgradeProxy(proxyAddress, SwiV2);
    await upgraded.waitForDeployment();

    const swiV2 = await ethers.getContractAt("SwiV2", proxyAddress);
    expect(await swiV2.version()).to.equal("2");
  });

  it("Non-admin cannot upgrade Swi contract", async function () {
    const proxyAddress = await swi.getAddress();
    const SwiV2 = await ethers.getContractFactory("SwiV2", buyer);

    await expect(upgrades.upgradeProxy(proxyAddress, SwiV2))
      .to.be.revertedWithCustomError(swi, "AccessControlUnauthorizedAccount")
      .withArgs(buyer.address, await swi.DEFAULT_ADMIN_ROLE());
  });

  it("Should allow signer (owner) to fulfill multiple tokens to buyer", async function () {
    const tokenURI1 = "ipfs://swi/token1";
    const tokenURI2 = "ipfs://swi/token2";
    const payAndMintAddr = await payAndMint.getAddress();

    const order1 = {
      buyer: buyer.address,
      tokenType: 1, // TokenType.SWI
      collection: await swi.getAddress(),
      tokenId: 1n,
      quantity: 3n,
      price: ethers.parseEther("0.01"),
      uriHash: ethers.keccak256(ethers.toUtf8Bytes(tokenURI1)),
      records: ethers.ZeroHash,
      nonce: 1n,
      deadline: BigInt(Math.floor(Date.now() / 1000) + 3600),
    };

    const signature1 = await signOrder(order1, owner, payAndMint);

    await expect(
      payAndMint
        .connect(buyer)
        .fulfill(order1, tokenURI1, signature1, { value: order1.price })
    )
      .to.emit(swi, "TransferSingle")
      .withArgs(payAndMintAddr, ethers.ZeroAddress, buyer.address, 1n, 3n);

    const order2 = {
      buyer: buyer.address,
      tokenType: 1,
      collection: await swi.getAddress(),
      tokenId: 1n,
      quantity: 1n,
      price: ethers.parseEther("0.02"),
      uriHash: ethers.keccak256(ethers.toUtf8Bytes(tokenURI2)),
      records: ethers.ZeroHash,
      nonce: 2n,
      deadline: BigInt(Math.floor(Date.now() / 1000) + 3600),
    };

    const signature2 = await signOrder(order2, owner, payAndMint);

    await expect(
      payAndMint
        .connect(buyer)
        .fulfill(order2, tokenURI2, signature2, { value: order2.price })
    )
      .to.emit(swi, "TransferSingle")
      .withArgs(payAndMintAddr, ethers.ZeroAddress, buyer.address, 1n, 1n);
  });

  it("Should revert when URI does not match", async function () {
    const tokenURI = "ipfs://swi/token1";
    const wrongTokenURI = "ipfs://swi/wrongtoken";
    const payAndMintAddr = await payAndMint.getAddress();
    const uriHash = ethers.keccak256(ethers.toUtf8Bytes(tokenURI));

    const order = {
      buyer: buyer.address,
      tokenType: 1,
      collection: await swi.getAddress(),
      tokenId: 1n,
      quantity: 1n,
      price: ethers.parseEther("0.01"),
      uriHash,
      records: ethers.ZeroHash,
      nonce: 1n,
      deadline: BigInt(Math.floor(Date.now() / 1000) + 3600),
    };

    const signature = await signOrder(order, owner, payAndMint);

    await expect(
      payAndMint
        .connect(buyer)
        .fulfill(order, wrongTokenURI, signature, { value: order.price })
    )
      .to.be.revertedWithCustomError(payAndMint, "URIMismatch")
      .withArgs(uriHash, ethers.keccak256(ethers.toUtf8Bytes(wrongTokenURI)));
  });
});
