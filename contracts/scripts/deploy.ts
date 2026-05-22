import { ethers } from "hardhat";

async function main() {
  const [deployer] = await ethers.getSigners();
  console.log("Deploying contracts with account:", deployer.address);
  console.log("Account balance:", (await ethers.provider.getBalance(deployer.address)).toString());

  // Deploy RideChain contract
  const RideChain = await ethers.getContractFactory("RideChain");
  const rideChain = await RideChain.deploy();
  
  await rideChain.waitForDeployment();
  const contractAddress = await rideChain.getAddress();
  
  console.log("RideChain deployed to:", contractAddress);
  
  // Set up admin
  const adminAddress = deployer.address;
  console.log("Admin address set to:", adminAddress);

  // Save deployment info
  const deploymentInfo = {
    network: (await ethers.provider.getNetwork()).name,
    contractAddress,
    deployer: deployer.address,
    timestamp: new Date().toISOString()
  };
  
  console.log("\nDeployment Info:");
  console.log(JSON.stringify(deploymentInfo, null, 2));

  // Verify if not on localhost
  if ((await ethers.provider.getNetwork()).chainId !== 31337n) {
    console.log("\nWaiting for contract deployment to be confirmed...");
    await rideChain.deploymentTransaction()?.wait(6);
    console.log("Contract deployment confirmed!");
  }
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
