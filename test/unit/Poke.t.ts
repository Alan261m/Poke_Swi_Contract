import { expect } from "chai";
import { ethers, upgrades } from "hardhat";
import { signOrder } from "../../utils/utils";

describe("PayAndMint + Poke Integration Tests", function () {
  let poke: any;
  let owner: any;
  let buyer: any;
  let payAndMint: any;

  beforeEach(async () => {
    [owner, buyer] = await ethers.getSigners();

    const poke = await ethers.getContractFactory("Poke", owner);
    const pokeContract = await upgrades.deployProxy(poke, [owner.address, ""], {
      kind: "uups",
    });

    const payAndMint = await ethers.getContractFactory("PayAndMint", owner);
    const payAndMintContract = await upgrades.deployProxy(
      payAndMint,
      [owner.address],
      {
        kind: "uups",
      }
    );
    await payAndMintContract.waitForDeployment();

    const payAndMintAddr = await payAndMintContract.getAddress();
    const minterRole = await pokeContract.MINTER_ROLE();
    await (await pokeContract.grantRole(minterRole, payAndMintAddr)).wait();
  });

  it("Should fail to fetch token URI for non-existent token", async function () {
    await expect(poke.tokenURI(999)).to.be.revertedWithCustomError(
      poke,
      "URIQueryForNonexistentToken"
    );
  });

  it("Should let admin (owner) set new treasury", async () => {
    const newTreasury = buyer.address;
    const tx = await payAndMint.connect(owner).setTreasury(newTreasury);
    await tx.wait();
    const treasuryAddress = await payAndMint.treasury();
    expect(treasuryAddress).to.equal(newTreasury);
  });

  it("Should fail to fulfill order with invalid signer", async function () {
    const tokenURI =
      "ipfs://bafybeifu53crwdk7oytu4c7mhncopqfe22wqwb7io272fkcpcg2x3ue66a";
    const uriHash = ethers.keccak256(ethers.toUtf8Bytes(tokenURI));

    const order = {
      buyer: buyer.address,
      tokenType: 0,
      collection: await poke.getAddress(),
      tokenId: 0n,
      quantity: 1n,
      price: ethers.parseEther("0.01"),
      uriHash,
      records: ethers.ZeroHash,
      nonce: 1n,
      deadline: BigInt(Math.floor(Date.now() / 1000) + 3600),
    };

    const invalidSignature = await signOrder(order, buyer, payAndMint);

    await expect(
      payAndMint
        .connect(buyer)
        .fulfill(order, tokenURI, invalidSignature, { value: order.price })
    )
      .to.be.revertedWithCustomError(payAndMint, "InvalidSigner")
      .withArgs(buyer.address);
  });

  it("Should fail to fulfill order after deadline", async function () {
    const tokenURI =
      "ipfs://bafybeifu53crwdk7oytu4c7mhncopqfe22wqwb7io272fkcpcg2x3ue66a";
    const uriHash = ethers.keccak256(ethers.toUtf8Bytes(tokenURI));
    const order = {
      buyer: buyer.address,
      tokenType: 0,
      collection: await poke.getAddress(),
      tokenId: 0n,
      quantity: 1n,
      price: ethers.parseEther("0.01"),
      uriHash,
      records: ethers.ZeroHash,
      nonce: 1n,
      deadline: BigInt(Math.floor(Date.now() / 1000) - 5),
    };
    const signature = await signOrder(order, owner, payAndMint);

    await expect(
      payAndMint
        .connect(buyer)
        .fulfill(order, tokenURI, signature, { value: order.price })
    ).to.be.revertedWithCustomError(payAndMint, "OrderExpired");
  });

  it("Should fail to fulfill order with insufficient payment", async function () {
    const tokenURI =
      "ipfs://bafybeifu53crwdk7oytu4c7mhncopqfe22wqwb7io272fkcpcg2x3ue66a";
    const uriHash = ethers.keccak256(ethers.toUtf8Bytes(tokenURI));

    const order = {
      buyer: buyer.address,
      tokenType: 0,
      collection: await poke.getAddress(),
      tokenId: 0n,
      quantity: 1n,
      price: ethers.parseEther("0.01"),
      uriHash,
      records: ethers.ZeroHash,
      nonce: 1n,
      deadline: BigInt(Math.floor(Date.now() / 1000) + 3600),
    };
    const signature = await signOrder(order, owner, payAndMint);

    await expect(
      payAndMint.connect(buyer).fulfill(order, tokenURI, signature, {
        value: ethers.parseEther("0.005"),
      })
    ).to.be.revertedWithCustomError(payAndMint, "InsufficientPayment");
  });

  it("Should transfer funds to treasury on successful fulfill", async function () {
    const tokenURI =
      "ipfs://bafybeifu53crwdk7oytu4c7mhncopqfe22wqwb7io272fkcpcg2x3ue66a";
    const uriHash = ethers.keccak256(ethers.toUtf8Bytes(tokenURI));

    const order = {
      buyer: buyer.address,
      tokenType: 0,
      collection: await poke.getAddress(),
      tokenId: 0n,
      quantity: 1n,
      price: ethers.parseEther("0.01"),
      uriHash,
      records: ethers.ZeroHash,
      nonce: 1n,
      deadline: BigInt(Math.floor(Date.now() / 1000) + 3600),
    };
    const signature = await signOrder(order, owner, payAndMint);

    const treasury = owner;
    const before = await ethers.provider.getBalance(treasury.address);
    await payAndMint
      .connect(buyer)
      .fulfill(order, tokenURI, signature, { value: order.price });
    const after = await ethers.provider.getBalance(treasury.address);

    expect(after).to.be.greaterThan(before);
  });
});
