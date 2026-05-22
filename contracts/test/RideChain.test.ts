import { expect } from "chai";
import { ethers } from "hardhat";
import { RideChain } from "../typechain-types";

describe("RideChain", function () {
  let rideChain: RideChain;
  let owner: any;
  let passenger: any;
  let driver: any;
  let driver2: any;
  let admin: any;

  const ROLE = {
    None: 0,
    Passenger: 1,
    Driver: 2,
    Admin: 3,
  };

  const STATUS = {
    Open: 0,
    Assigned: 1,
    InProgress: 2,
    Completed: 3,
    Disputed: 4,
    Cancelled: 5,
  };

  beforeEach(async function () {
    const RideChainFactory = await ethers.getContractFactory("RideChain");
    rideChain = await RideChainFactory.deploy() as RideChain;
    await rideChain.waitForDeployment();

    [owner, passenger, driver, driver2, admin] = await ethers.getSigners();
  });

  describe("User Registration", function () {
    it("should register a passenger", async function () {
      await rideChain.connect(passenger).registerUser("Alice", ROLE.Passenger);
      
      const user = await rideChain.getUser(passenger.address);
      expect(user.name).to.equal("Alice");
      expect(user.role).to.equal(ROLE.Passenger);
      expect(user.isVerified).to.equal(true);
      expect(user.exists).to.equal(true);
    });

    it("should register a driver (unverified initially)", async function () {
      await rideChain.connect(driver).registerUser("Bob", ROLE.Driver);
      
      const user = await rideChain.getUser(driver.address);
      expect(user.name).to.equal("Bob");
      expect(user.role).to.equal(ROLE.Driver);
      expect(user.isVerified).to.equal(false);
    });

    it("should not allow double registration", async function () {
      await rideChain.connect(passenger).registerUser("Alice", ROLE.Passenger);
      await expect(
        rideChain.connect(passenger).registerUser("Alice 2", ROLE.Passenger)
      ).to.be.revertedWith("User already registered");
    });

    it("should register a vehicle for driver", async function () {
      await rideChain.connect(driver).registerUser("Bob", ROLE.Driver);
      await rideChain.connect(driver).registerVehicle("ABC-123", "car", "ipfs://hash");
      
      const vehicle = await rideChain.getVehicle(driver.address);
      expect(vehicle.plateNumber).to.equal("ABC-123");
      expect(vehicle.vehicleType).to.equal("car");
      expect(vehicle.exists).to.equal(true);
      expect(vehicle.isVerified).to.equal(false);
    });
  });

  describe("Admin Functions", function () {
    beforeEach(async function () {
      await rideChain.connect(driver).registerUser("Bob", ROLE.Driver);
      await rideChain.connect(driver).registerVehicle("ABC-123", "car", "ipfs://hash");
    });

    it("should allow admin to verify driver", async function () {
      await rideChain.connect(owner).verifyDriver(driver.address, true);
      
      const user = await rideChain.getUser(driver.address);
      const vehicle = await rideChain.getVehicle(driver.address);
      
      expect(user.isVerified).to.equal(true);
      expect(vehicle.isVerified).to.equal(true);
    });

    it("should allow admin to add other admins", async function () {
      await rideChain.connect(owner).setAdmin(admin.address, true);
      
      // Admin should be able to verify drivers
      await rideChain.connect(admin).verifyDriver(driver.address, true);
      
      const user = await rideChain.getUser(driver.address);
      expect(user.isVerified).to.equal(true);
    });
  });

  describe("Ride Creation", function () {
    beforeEach(async function () {
      await rideChain.connect(passenger).registerUser("Alice", ROLE.Passenger);
    });

    it("should create a ride with correct parameters", async function () {
      const fare = ethers.parseEther("0.01");
      const scheduledTime = Math.floor(Date.now() / 1000) + 3600;
      
      await rideChain.connect(passenger).createRide(
        "123 Main St",
        "456 Oak Ave",
        40001,  // pickupLat (positive for test)
        74000,  // pickupLng (positive for test)
        40002,  // dropoffLat
        74001,  // dropoffLng
        scheduledTime,
        2,      // seats
        fare,
        { value: fare }
      );

      const ride = await rideChain.getRide(1);
      expect(ride.passenger).to.equal(passenger.address);
      expect(ride.pickupLocation).to.equal("123 Main St");
      expect(ride.dropoffLocation).to.equal("456 Oak Ave");
      expect(ride.fare).to.equal(fare);
      expect(ride.status).to.equal(STATUS.Open);
      expect(ride.seatsNeeded).to.equal(2);
    });

    it("should reject ride with insufficient payment", async function () {
      const fare = ethers.parseEther("0.01");
      
      await expect(
        rideChain.connect(passenger).createRide(
          "123 Main St",
          "456 Oak Ave",
          40001,
          74000,
          40002,
          74001,
          0,
          1,
          fare,
          { value: ethers.parseEther("0.005") }
        )
      ).to.be.revertedWith("Insufficient fare deposit");
    });

    it("should reject ride with invalid seat count", async function () {
      const fare = ethers.parseEther("0.01");
      
      await expect(
        rideChain.connect(passenger).createRide(
          "123 Main St",
          "456 Oak Ave",
          40001,
          74000,
          40002,
          74001,
          0,
          0,  // Invalid
          fare,
          { value: fare }
        )
      ).to.be.revertedWith("Invalid seat count");
    });
  });

  describe("Ride Lifecycle", function () {
    let fare: any;

    beforeEach(async function () {
      await rideChain.connect(passenger).registerUser("Alice", ROLE.Passenger);
      await rideChain.connect(driver).registerUser("Bob", ROLE.Driver);
      await rideChain.connect(driver).registerVehicle("ABC-123", "car", "ipfs://hash");
      await rideChain.connect(owner).verifyDriver(driver.address, true);
      
      fare = ethers.parseEther("0.01");
      
      await rideChain.connect(passenger).createRide(
        "123 Main St",
        "456 Oak Ave",
        40001,
        74000,
        40002,
        74001,
        0,
        1,
        fare,
        { value: fare }
      );
    });

    it("should allow driver to accept ride", async function () {
      await rideChain.connect(driver).acceptRide(1);
      
      const ride = await rideChain.getRide(1);
      expect(ride.driver).to.equal(driver.address);
      expect(ride.status).to.equal(STATUS.Assigned);
    });

    it("should allow driver to start ride", async function () {
      await rideChain.connect(driver).acceptRide(1);
      await rideChain.connect(driver).startRide(1);
      
      const ride = await rideChain.getRide(1);
      expect(ride.status).to.equal(STATUS.InProgress);
    });

    it("should complete ride when both parties confirm", async function () {
      await rideChain.connect(driver).acceptRide(1);
      await rideChain.connect(driver).startRide(1);
      
      // Both parties confirm
      await rideChain.connect(passenger).confirmCompletion(1);
      await rideChain.connect(driver).confirmCompletion(1);
      
      const ride = await rideChain.getRide(1);
      expect(ride.status).to.equal(STATUS.Completed);
    });

    it("should allow cancellation by passenger before start", async function () {
      await rideChain.connect(passenger).cancelRide(1);
      
      const ride = await rideChain.getRide(1);
      expect(ride.status).to.equal(STATUS.Cancelled);
    });

    it("should refund passenger when cancelling open ride", async function () {
      const initialBalance = await ethers.provider.getBalance(passenger.address);
      
      await rideChain.connect(passenger).cancelRide(1);
      
      const finalBalance = await ethers.provider.getBalance(passenger.address);
      expect(finalBalance).to.be.gt(initialBalance);
    });
  });

  describe("Dispute Resolution", function () {
    let fare: any;

    beforeEach(async function () {
      await rideChain.connect(passenger).registerUser("Alice", ROLE.Passenger);
      await rideChain.connect(driver).registerUser("Bob", ROLE.Driver);
      await rideChain.connect(driver).registerVehicle("ABC-123", "car", "ipfs://hash");
      await rideChain.connect(owner).verifyDriver(driver.address, true);
      
      fare = ethers.parseEther("0.01");
      
      await rideChain.connect(passenger).createRide(
        "123 Main St",
        "456 Oak Ave",
        40001,
        74000,
        40002,
        74001,
        0,
        1,
        fare,
        { value: fare }
      );
      
      await rideChain.connect(driver).acceptRide(1);
      await rideChain.connect(driver).startRide(1);
    });

    it("should allow raising a dispute", async function () {
      await rideChain.connect(passenger).raiseDispute(1, "Driver took wrong route");
      
      const ride = await rideChain.getRide(1);
      expect(ride.status).to.equal(STATUS.Disputed);
    });

    it("should allow admin to resolve dispute", async function () {
      await rideChain.connect(passenger).raiseDispute(1, "Driver took wrong route");
      await rideChain.connect(owner).resolveDispute(1, 50, 50);
      
      const ride = await rideChain.getRide(1);
      expect(ride.status).to.equal(STATUS.Completed);
    });
  });

  describe("Rating System", function () {
    beforeEach(async function () {
      await rideChain.connect(passenger).registerUser("Alice", ROLE.Passenger);
      await rideChain.connect(driver).registerUser("Bob", ROLE.Driver);
      await rideChain.connect(driver).registerVehicle("ABC-123", "car", "ipfs://hash");
      await rideChain.connect(owner).verifyDriver(driver.address, true);
      
      const fare = ethers.parseEther("0.01");
      
      await rideChain.connect(passenger).createRide(
        "123 Main St",
        "456 Oak Ave",
        40001,
        74000,
        40002,
        74001,
        0,
        1,
        fare,
        { value: fare }
      );
      
      await rideChain.connect(driver).acceptRide(1);
      await rideChain.connect(driver).startRide(1);
      await rideChain.connect(passenger).confirmCompletion(1);
      await rideChain.connect(driver).confirmCompletion(1);
    });

    it("should allow rating after ride completion", async function () {
      await rideChain.connect(passenger).submitRating(1, 5, "Great ride!");
      
      const ratings = await rideChain.getUserRatings(driver.address);
      expect(ratings.length).to.equal(1);
      expect(ratings[0].score).to.equal(5);
      expect(ratings[0].comment).to.equal("Great ride!");
    });

    it("should calculate average rating correctly", async function () {
      await rideChain.connect(passenger).submitRating(1, 5, "Great!");
      
      // Add second ride
      const fare = ethers.parseEther("0.01");
      await rideChain.connect(passenger).createRide(
        "789 Pine St",
        "101 Maple Dr",
        40001,
        -74000,
        40002,
        -74001,
        0,
        1,
        fare,
        { value: fare }
      );
      
      await rideChain.connect(driver).acceptRide(2);
      await rideChain.connect(driver).startRide(2);
      await rideChain.connect(passenger).confirmCompletion(2);
      await rideChain.connect(driver).confirmCompletion(2);
      
      await rideChain.connect(passenger).submitRating(2, 4, "Good ride");
      
      const user = await rideChain.getUser(driver.address);
      expect(user.rating).to.equal(4); // (5 + 4) / 2
      expect(user.totalRatings).to.equal(2);
    });

    it("should reject invalid rating scores", async function () {
      await expect(
        rideChain.connect(passenger).submitRating(1, 6, "Invalid")
      ).to.be.revertedWith("Invalid score");
      
      await expect(
        rideChain.connect(passenger).submitRating(1, 0, "Invalid")
      ).to.be.revertedWith("Invalid score");
    });
  });

  describe("Payment Flow", function () {
    let fare: any;

    beforeEach(async function () {
      await rideChain.connect(passenger).registerUser("Alice", ROLE.Passenger);
      await rideChain.connect(driver).registerUser("Bob", ROLE.Driver);
      await rideChain.connect(driver).registerVehicle("ABC-123", "car", "ipfs://hash");
      await rideChain.connect(owner).verifyDriver(driver.address, true);
      
      fare = ethers.parseEther("1"); // 1 ETH
      
      await rideChain.connect(passenger).createRide(
        "123 Main St",
        "456 Oak Ave",
        40001,
        74000,
        40002,
        74001,
        0,
        1,
        fare,
        { value: fare }
      );
    });

    it("should transfer correct payment to driver after completion", async function () {
      const initialDriverBalance = await ethers.provider.getBalance(driver.address);
      
      // Complete ride flow
      await rideChain.connect(driver).acceptRide(1);
      await rideChain.connect(driver).startRide(1);
      
      // Both parties confirm
      await rideChain.connect(passenger).confirmCompletion(1);
      await rideChain.connect(driver).confirmCompletion(1);
      
      const ride = await rideChain.getRide(1);
      expect(ride.status).to.equal(STATUS.Completed);
      
      // Check driver received payment (minus gas)
      const finalDriverBalance = await ethers.provider.getBalance(driver.address);
      const driverReceived = finalDriverBalance - initialDriverBalance;
      
      // Expected: fare - platformFee (2%) = 1 ETH - 0.02 ETH = 0.98 ETH
      const expectedPayment = ethers.parseEther("0.98");
      const gasEstimation = ethers.parseEther("0.001"); // Allow some gas
      
      expect(driverReceived + gasEstimation).to.be.gte(expectedPayment);
      expect(driverReceived).to.be.lte(expectedPayment); // Due to gas costs
    });

    it("should prevent starting ride without driver assigned", async function () {
      // Try to start without accepting - should fail because ride is not in Assigned state
      await expect(
        rideChain.connect(driver).startRide(1)
      ).to.be.revertedWith("Ride not assigned");
    });

    it("should prevent acceptRide when driver already assigned", async function () {
      await rideChain.connect(driver).acceptRide(1);
      
      // Try to accept again with different driver (should fail)
      await expect(
        rideChain.connect(driver2).registerUser("Charlie", ROLE.Driver)
      ).to.not.be.reverted;
      
      await rideChain.connect(driver2).registerVehicle("XYZ-999", "car", "ipfs://hash");
      await rideChain.connect(owner).verifyDriver(driver2.address, true);
      
      // Ride is now Assigned, not Open - so onlyOpenRide modifier will fail
      await expect(
        rideChain.connect(driver2).acceptRide(1)
      ).to.be.revertedWith("Ride not open");
    });

    it("should only allow assigned driver to start ride", async function () {
      await rideChain.connect(driver).acceptRide(1);
      
      // Register and verify another driver
      await rideChain.connect(driver2).registerUser("Charlie", ROLE.Driver);
      await rideChain.connect(driver2).registerVehicle("XYZ-999", "car", "ipfs://hash");
      await rideChain.connect(owner).verifyDriver(driver2.address, true);
      
      // Wrong driver tries to start
      await expect(
        rideChain.connect(driver2).startRide(1)
      ).to.be.revertedWith("Not the assigned driver");
      
      // Correct driver starts
      await rideChain.connect(driver).startRide(1);
      
      const ride = await rideChain.getRide(1);
      expect(ride.status).to.equal(STATUS.InProgress);
    });
  });

  describe("View Functions", function () {
    it("should get open rides", async function () {
      await rideChain.connect(passenger).registerUser("Alice", ROLE.Passenger);
      await rideChain.connect(passenger).createRide(
        "Location 1",
        "Location 2",
        40001,
        -74000,
        40002,
        -74001,
        0,
        1,
        ethers.parseEther("0.01"),
        { value: ethers.parseEther("0.01") }
      );
      
      const openRides = await rideChain.getOpenRides(0, 10);
      expect(openRides.length).to.equal(1);
    });

    it("should get user's rides", async function () {
      await rideChain.connect(passenger).registerUser("Alice", ROLE.Passenger);
      await rideChain.connect(passenger).createRide(
        "Location 1",
        "Location 2",
        40001,
        -74000,
        40002,
        -74001,
        0,
        1,
        ethers.parseEther("0.01"),
        { value: ethers.parseEther("0.01") }
      );
      
      const userRides = await rideChain.getUserRides(passenger.address);
      expect(userRides.length).to.equal(1);
      expect(userRides[0].passenger).to.equal(passenger.address);
    });
  });
});
