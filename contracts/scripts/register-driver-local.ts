import { ethers } from "hardhat";

async function main() {
  const [admin, driver] = await ethers.getSigners();
  const contractAddress = "0x5FbDB2315678afecb367f032d93F642f64180aa3";
  
  console.log("Admin address (Account #0):", admin.address);
  console.log("Driver address (Account #1):", driver.address);

  // Connect to the deployed contract
  const RideChain = await ethers.getContractFactory("RideChain");
  const rideChain = RideChain.attach(contractAddress);

  // 1. Register driver account on blockchain (using driver signer)
  console.log("\n1. Registering driver on blockchain...");
  try {
    const tx1 = await rideChain.connect(driver).registerUser("Tài Xế", 2); // 2 = Role.Driver
    await tx1.wait();
    console.log("Driver registered successfully on blockchain!");
  } catch (error: any) {
    if (error.message.includes("already registered")) {
      console.log("Driver already registered on blockchain.");
    } else {
      throw error;
    }
  }

  // 2. Register vehicle (using driver signer)
  console.log("\n2. Registering vehicle for driver...");
  try {
    const tx2 = await rideChain.connect(driver).registerVehicle("29A-12345", "car", "ipfs://license_hash");
    await tx2.wait();
    console.log("Vehicle registered successfully on blockchain!");
  } catch (error: any) {
    console.error("Vehicle registration failed:", error.message);
  }

  // 3. Verify driver (using admin signer)
  console.log("\n3. Verifying driver on blockchain...");
  try {
    const tx3 = await rideChain.connect(admin).verifyDriver(driver.address, true);
    await tx3.wait();
    console.log("Driver and vehicle verified successfully on blockchain by Admin!");
  } catch (error: any) {
    console.error("Verification failed:", error.message);
  }

  console.log("\n--- Done! ---");
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
