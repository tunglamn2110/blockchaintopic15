// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "hardhat/console.sol";

/**
 * @title RideChain - Decentralized Ride-Hailing Platform
 * @notice This smart contract manages ride requests, payments, and ratings
 * on the Ethereum blockchain, enabling trustless peer-to-peer transactions.
 */
contract RideChain {
    // ============================================
    // Enums
    // ============================================
    
    enum Role {
        None,
        Passenger,
        Driver,
        Admin
    }

    enum RideStatus {
        Open,
        Assigned,
        InProgress,
        Completed,
        Disputed,
        Cancelled
    }

    // ============================================
    // Structs
    // ============================================
    
    struct User {
        string name;
        Role role;
        bool isVerified;
        uint256 rating;
        uint256 totalRatings;
        bool exists;
    }

    struct Vehicle {
        string plateNumber;
        string vehicleType;
        string licenseImageHash;
        bool isVerified;
        bool exists;
    }

    struct RideRequest {
        address passenger;
        address driver;
        string pickupLocation;
        string dropoffLocation;
        int256 pickupLat;
        int256 pickupLng;
        int256 dropoffLat;
        int256 dropoffLng;
        uint256 scheduledTime;
        uint8 seatsNeeded;
        uint256 fare;
        RideStatus status;
        uint256 createdAt;
        uint256 completedAt;
        bool passengerConfirmed;
        bool driverConfirmed;
    }

    struct Rating {
        uint256 rideId;
        address from;
        address to;
        uint8 score;
        string comment;
        uint256 timestamp;
    }

    // ============================================
    // State Variables
    // ============================================
    
    address public owner;
    uint256 public rideCounter;
    uint256 public platformFeePercent = 2; // 2% platform fee
    uint256 public cancellationFeePercent = 5; // 5% fee if passenger cancels after assigned

    mapping(address => User) public users;
    mapping(address => Vehicle) public vehicles;
    mapping(uint256 => RideRequest) public rides;
    mapping(uint256 => Rating[]) public rideRatings;
    mapping(address => Rating[]) public userRatings;
    mapping(address => bool) public admins;

    // Events
    event UserRegistered(address indexed user, string name, Role role);
    event DriverVerified(address indexed driver, bool verified);
    event RideCreated(
        uint256 indexed rideId,
        address indexed passenger,
        string pickupLocation,
        string dropoffLocation,
        uint256 fare
    );
    event RideAccepted(uint256 indexed rideId, address indexed driver);
    event RideStarted(uint256 indexed rideId);
    event RideCompleted(uint256 indexed rideId, uint256 driverPayment, uint256 platformFee);
    event RideCancelled(uint256 indexed rideId, address indexed canceller, uint256 refundAmount);
    event RideDisputed(uint256 indexed rideId, address indexed raisedBy, string reason);
    event DisputeResolved(uint256 indexed rideId, address resolver, string resolution);
    event RatingSubmitted(uint256 indexed rideId, address indexed from, address indexed to, uint8 score);
    event FundsDeposited(address indexed user, uint256 amount);
    event FundsWithdrawn(address indexed user, uint256 amount);
    event PaymentReleased(uint256 indexed rideId, address indexed driver, uint256 amount);
    event RefundIssued(uint256 indexed rideId, address indexed passenger, uint256 amount);
    
    // Modifiers
    modifier onlyRegistered() {
        require(users[msg.sender].exists, "User not registered");
        _;
    }

    modifier onlyPassenger() {
        require(users[msg.sender].role == Role.Passenger, "Not a passenger");
        _;
    }

    modifier onlyDriver() {
        require(users[msg.sender].role == Role.Driver, "Not a driver");
        _;
    }

    modifier onlyVerifiedDriver() {
        require(users[msg.sender].role == Role.Driver, "Not a driver");
        require(users[msg.sender].isVerified, "Driver not verified");
        require(vehicles[msg.sender].exists && vehicles[msg.sender].isVerified, "Vehicle not verified");
        _;
    }

    modifier onlyAdmin() {
        require(admins[msg.sender] || msg.sender == owner, "Not an admin");
        _;
    }

    modifier onlyParticipant(uint256 rideId) {
        require(
            rides[rideId].passenger == msg.sender || rides[rideId].driver == msg.sender,
            "Not a ride participant"
        );
        _;
    }

    modifier onlyOpenRide(uint256 rideId) {
        require(rides[rideId].status == RideStatus.Open, "Ride not open");
        _;
    }

    modifier onlyAssignedRide(uint256 rideId) {
        require(rides[rideId].status == RideStatus.Assigned, "Ride not assigned");
        require(rides[rideId].driver == msg.sender, "Not the assigned driver");
        require(rides[rideId].driver != address(0), "Driver address invalid");
        require(users[msg.sender].isVerified, "Driver not verified");
        _;
    }

    modifier onlyInProgressRide(uint256 rideId) {
        require(rides[rideId].status == RideStatus.InProgress, "Ride not in progress");
        _;
    }

    // ============================================
    // Constructor
    // ============================================
    
    constructor() {
        owner = msg.sender;
        admins[msg.sender] = true;
        rideCounter = 0;
    }

    // ============================================
    // User Management Functions
    // ============================================

    /**
     * @notice Register a new user (passenger or driver)
     * @param name User's display name
     * @param role User's role (Passenger or Driver)
     */
    function registerUser(string memory name, Role role) external {
        require(!users[msg.sender].exists, "User already registered");
        require(role == Role.Passenger || role == Role.Driver, "Invalid role");
        require(bytes(name).length > 0, "Name required");

        users[msg.sender] = User({
            name: name,
            role: role,
            isVerified: role != Role.Driver, // Drivers need verification
            rating: 0,
            totalRatings: 0,
            exists: true
        });

        emit UserRegistered(msg.sender, name, role);
    }

    /**
     * @notice Register a vehicle for drivers
     * @param plateNumber Vehicle plate number
     * @param vehicleType Type of vehicle (car, motorcycle, van)
     * @param licenseImageHash IPFS hash of license image
     */
    function registerVehicle(
        string memory plateNumber,
        string memory vehicleType,
        string memory licenseImageHash
    ) external onlyDriver {
        require(bytes(plateNumber).length > 0, "Plate number required");
        
        vehicles[msg.sender] = Vehicle({
            plateNumber: plateNumber,
            vehicleType: vehicleType,
            licenseImageHash: licenseImageHash,
            isVerified: false,
            exists: true
        });
    }

    /**
     * @notice Admin verifies a driver
     * @param driver Address of the driver to verify
     * @param verified Verification status
     */
    function verifyDriver(address driver, bool verified) external onlyAdmin {
        require(users[driver].exists, "User not found");
        require(users[driver].role == Role.Driver, "Not a driver");
        
        users[driver].isVerified = verified;
        vehicles[driver].isVerified = verified;
        
        emit DriverVerified(driver, verified);
    }

    /**
     * @notice Add or remove admin privileges
     * @param admin Address to modify
     * @param isAdmin New admin status
     */
    function setAdmin(address admin, bool isAdmin) external onlyAdmin {
        admins[admin] = isAdmin;
    }

    // ============================================
    // Ride Functions
    // ============================================

    /**
     * @notice Create a new ride request
     * @param pickupLocation Text description of pickup
     * @param dropoffLocation Text description of dropoff
     * @param pickupLat Latitude of pickup
     * @param pickupLng Longitude of pickup
     * @param dropoffLat Latitude of dropoff
     * @param dropoffLng Longitude of dropoff
     * @param scheduledTime Unix timestamp for scheduled pickup (0 for immediate)
     * @param seatsNeeded Number of seats required
     * @param fare Offer price for the ride
     */
    function createRide(
        string memory pickupLocation,
        string memory dropoffLocation,
        int256 pickupLat,
        int256 pickupLng,
        int256 dropoffLat,
        int256 dropoffLng,
        uint256 scheduledTime,
        uint8 seatsNeeded,
        uint256 fare
    ) external payable onlyPassenger returns (uint256) {
        require(bytes(pickupLocation).length > 0, "Pickup location required");
        require(bytes(dropoffLocation).length > 0, "Dropoff location required");
        require(msg.value >= fare, "Insufficient fare deposit");
        require(seatsNeeded > 0 && seatsNeeded <= 8, "Invalid seat count");

        rideCounter++;
        uint256 newRideId = rideCounter;

        rides[newRideId] = RideRequest({
            passenger: msg.sender,
            driver: address(0),
            pickupLocation: pickupLocation,
            dropoffLocation: dropoffLocation,
            pickupLat: pickupLat,
            pickupLng: pickupLng,
            dropoffLat: dropoffLat,
            dropoffLng: dropoffLng,
            scheduledTime: scheduledTime,
            seatsNeeded: seatsNeeded,
            fare: fare,
            status: RideStatus.Open,
            createdAt: block.timestamp,
            completedAt: 0,
            passengerConfirmed: false,
            driverConfirmed: false
        });

        emit RideCreated(newRideId, msg.sender, pickupLocation, dropoffLocation, fare);
        emit FundsDeposited(msg.sender, fare);

        return newRideId;
    }

    /**
     * @notice Accept a ride as a driver
     * @param rideId ID of the ride to accept
     */
    function acceptRide(uint256 rideId) external onlyDriver onlyOpenRide(rideId) {
        require(rides[rideId].fare > 0, "Ride does not exist");
        require(rides[rideId].driver == address(0), "Ride already has a driver");
        if (rides[rideId].scheduledTime > 0) {
            require(
                block.timestamp <= rides[rideId].scheduledTime + 3600,
                "Ride expired"
            );
        }

        rides[rideId].driver = msg.sender;
        rides[rideId].status = RideStatus.Assigned;

        emit RideAccepted(rideId, msg.sender);
    }

    /**
     * @notice Start a ride (driver picks up passenger)
     * @param rideId ID of the ride to start
     */
    function startRide(uint256 rideId) external onlyAssignedRide(rideId) {
        rides[rideId].status = RideStatus.InProgress;

        emit RideStarted(rideId);
    }

    /**
     * @notice Confirm ride completion by a participant
     * @param rideId ID of the ride
     */
    function confirmCompletion(uint256 rideId) external onlyInProgressRide(rideId) onlyParticipant(rideId) {
        if (rides[rideId].passenger == msg.sender) {
            rides[rideId].passengerConfirmed = true;
        } else {
            rides[rideId].driverConfirmed = true;
        }

        // If both confirmed, complete the ride and release funds
        if (rides[rideId].passengerConfirmed && rides[rideId].driverConfirmed) {
            _completeRide(rideId);
        }
    }

    /**
     * @notice Cancel a ride (only before it starts)
     * @param rideId ID of the ride to cancel
     */
    function cancelRide(uint256 rideId) external onlyRegistered onlyParticipant(rideId) {
        require(
            rides[rideId].status == RideStatus.Open || 
            rides[rideId].status == RideStatus.Assigned,
            "Cannot cancel ride in current state"
        );

        uint256 fare = rides[rideId].fare;
        uint256 refundAmount = fare;

        // If driver assigned, apply cancellation fee (5%)
        if (rides[rideId].status == RideStatus.Assigned) {
            uint256 cancellationFee = (fare * cancellationFeePercent) / 100;
            refundAmount = fare - cancellationFee;
        }

        // Refund passenger
        if (refundAmount > 0) {
            _refundPassenger(rideId, refundAmount);
        }

        rides[rideId].status = RideStatus.Cancelled;

        emit RideCancelled(rideId, msg.sender, refundAmount);
    }

    /**
     * @notice Raise a dispute for a ride
     * @param rideId ID of the disputed ride
     * @param reason Reason for the dispute
     */
    function raiseDispute(uint256 rideId, string memory reason) 
        external 
        onlyParticipant(rideId) 
    {
        require(
            rides[rideId].status == RideStatus.InProgress ||
            rides[rideId].status == RideStatus.Completed,
            "Cannot dispute ride in current state"
        );

        rides[rideId].status = RideStatus.Disputed;

        emit RideDisputed(rideId, msg.sender, reason);
    }

    /**
     * @notice Resolve a dispute (admin only)
     * @param rideId ID of the disputed ride
     * @param passengerShare Percentage going to passenger (0-100)
     * @param driverShare Percentage going to driver (0-100)
     */
    function resolveDispute(
        uint256 rideId,
        uint8 passengerShare,
        uint8 driverShare
    ) external onlyAdmin {
        require(rides[rideId].status == RideStatus.Disputed, "Ride not disputed");
        require(passengerShare + driverShare == 100, "Shares must equal 100");

        // FIX: Prevent double payment - check if already resolved
        require(rides[rideId].completedAt == 0, "Dispute already resolved");

        uint256 fare = rides[rideId].fare;
        address passenger = rides[rideId].passenger;
        address driver = rides[rideId].driver;

        // Transfer shares
        if (passengerShare > 0) {
            (bool success, ) = payable(passenger).call{value: (fare * passengerShare) / 100}("");
            require(success, "Transfer to passenger failed");
        }
        
        if (driverShare > 0) {
            (bool success, ) = payable(driver).call{value: (fare * driverShare) / 100}("");
            require(success, "Transfer to driver failed");
        }

        rides[rideId].status = RideStatus.Completed;
        rides[rideId].completedAt = block.timestamp;

        emit DisputeResolved(rideId, msg.sender, "Dispute resolved with custom split");
    }

    /**
     * @notice Internal function to complete a ride
     */
    function _completeRide(uint256 rideId) internal {
        // FIX: Prevent race condition - check if already completed
        require(rides[rideId].completedAt == 0, "Ride already completed");
        
        address driver = rides[rideId].driver;
        require(driver != address(0), "Driver address is zero");
        
        uint256 fare = rides[rideId].fare;
        require(fare > 0, "Fare is zero");
        
        // Calculate platform fee
        uint256 platformFee = (fare * platformFeePercent) / 100;
        uint256 driverPayment = fare - platformFee;

        // Transfer to driver - use low-level call for better error handling
        (bool success, bytes memory data) = payable(driver).call{value: driverPayment}("");
        
        if (!success) {
            // If transfer fails, try to provide more context
            if (data.length > 0) {
                revert("Transfer to driver failed");
            }
            revert("Transfer to driver failed - possible contract issue");
        }

        rides[rideId].status = RideStatus.Completed;
        rides[rideId].completedAt = block.timestamp;

        emit RideCompleted(rideId, driverPayment, platformFee);
        emit PaymentReleased(rideId, driver, driverPayment);
        emit FundsWithdrawn(driver, driverPayment);
    }

    /**
     * @notice Internal function to refund passenger
     * @param rideId ID of the ride
     * @param amount Amount to refund
     */
    function _refundPassenger(uint256 rideId, uint256 amount) internal {
        address passenger = rides[rideId].passenger;

        (bool success, ) = payable(passenger).call{value: amount}("");
        require(success, "Refund failed");

        emit RefundIssued(rideId, passenger, amount);
        emit FundsWithdrawn(passenger, amount);
    }

    // ============================================
    // Rating Functions
    // ============================================

    /**
     * @notice Submit a rating for a completed ride
     * @param rideId ID of the ride
     * @param score Rating score (1-5)
     * @param comment Optional comment
     */
    function submitRating(
        uint256 rideId,
        uint8 score,
        string memory comment
    ) external onlyParticipant(rideId) {
        require(
            rides[rideId].status == RideStatus.Completed,
            "Can only rate completed rides"
        );
        require(score >= 1 && score <= 5, "Invalid score");

        address to;
        if (rides[rideId].passenger == msg.sender) {
            to = rides[rideId].driver;
        } else {
            to = rides[rideId].passenger;
        }

        // Create rating
        Rating memory newRating = Rating({
            rideId: rideId,
            from: msg.sender,
            to: to,
            score: score,
            comment: comment,
            timestamp: block.timestamp
        });

        rideRatings[rideId].push(newRating);
        userRatings[to].push(newRating);

        // Update user rating
        User storage user = users[to];
        user.totalRatings++;
        user.rating = ((user.rating * (user.totalRatings - 1)) + score) / user.totalRatings;

        emit RatingSubmitted(rideId, msg.sender, to, score);
    }

    // ============================================
    // View Functions
    // ============================================

    /**
     * @notice Get user details
     */
    function getUser(address userAddress) external view returns (User memory) {
        return users[userAddress];
    }

    /**
     * @notice Get vehicle details
     */
    function getVehicle(address driverAddress) external view returns (Vehicle memory) {
        return vehicles[driverAddress];
    }

    /**
     * @notice Get ride details
     */
    function getRide(uint256 rideId) external view returns (RideRequest memory) {
        return rides[rideId];
    }

    /**
     * @notice Get ratings for a user
     */
    function getUserRatings(address userAddress) external view returns (Rating[] memory) {
        return userRatings[userAddress];
    }

    /**
     * @notice Get ratings for a ride
     */
    function getRideRatings(uint256 rideId) external view returns (Rating[] memory) {
        return rideRatings[rideId];
    }

    /**
     * @notice Get open rides count
     */
    function getOpenRidesCount() external view returns (uint256) {
        uint256 count = 0;
        for (uint256 i = 1; i <= rideCounter; i++) {
            if (rides[i].status == RideStatus.Open) {
                count++;
            }
        }
        return count;
    }

    /**
     * @notice Get all open rides (paginated)
     */
    function getOpenRides(uint256 offset, uint256 limit) external view returns (RideRequest[] memory) {
        uint256 openCount = 0;
        for (uint256 i = 1; i <= rideCounter; i++) {
            if (rides[i].status == RideStatus.Open) {
                openCount++;
            }
        }

        uint256 end = offset + limit;
        if (end > openCount) end = openCount;

        RideRequest[] memory openRides = new RideRequest[](end - offset);
        uint256 index = 0;

        for (uint256 i = 1; i <= rideCounter && index < limit; i++) {
            if (rides[i].status == RideStatus.Open) {
                if (index >= offset) {
                    openRides[index - offset] = rides[i];
                }
                index++;
            }
        }

        return openRides;
    }

    /**
     * @notice Get user's rides (as passenger or driver)
     */
    function getUserRides(address userAddress) external view returns (RideRequest[] memory) {
        uint256 count = 0;
        for (uint256 i = 1; i <= rideCounter; i++) {
            if (rides[i].passenger == userAddress || rides[i].driver == userAddress) {
                count++;
            }
        }

        RideRequest[] memory userRides = new RideRequest[](count);
        uint256 index = 0;

        for (uint256 i = 1; i <= rideCounter; i++) {
            if (rides[i].passenger == userAddress || rides[i].driver == userAddress) {
                userRides[index] = rides[i];
                index++;
            }
        }

        return userRides;
    }

    /**
     * @notice Get pending driver verifications
     */
    function getPendingDrivers() external view onlyAdmin returns (address[] memory) {
        uint256 count = 0;
        for (uint256 i = 1; i <= rideCounter; i++) {
            // We'll check users instead
        }

        // Count unverified drivers
        uint256 unverifiedCount = 0;
        // Note: In production, you'd maintain a separate list of drivers
        // This is a simplified version
        
        address[] memory result = new address[](unverifiedCount);
        return result;
    }

    /**
     * @notice Get disputed rides
     */
    function getDisputedRides() external view onlyAdmin returns (RideRequest[] memory) {
        uint256 count = 0;
        for (uint256 i = 1; i <= rideCounter; i++) {
            if (rides[i].status == RideStatus.Disputed) {
                count++;
            }
        }

        RideRequest[] memory disputedRides = new RideRequest[](count);
        uint256 index = 0;

        for (uint256 i = 1; i <= rideCounter; i++) {
            if (rides[i].status == RideStatus.Disputed) {
                disputedRides[index] = rides[i];
                index++;
            }
        }

        return disputedRides;
    }

    // ============================================
    // Utility Functions
    // ============================================

    /**
     * @notice Update platform fee
     */
    function setPlatformFee(uint256 newFeePercent) external onlyAdmin {
        require(newFeePercent <= 10, "Fee too high");
        platformFeePercent = newFeePercent;
    }

    /**
     * @notice Withdraw accumulated fees (admin only)
     */
    function withdrawFees() external onlyAdmin {
        uint256 balance = address(this).balance;
        require(balance > 0, "No balance");
        
        (bool success, ) = payable(owner).call{value: balance}("");
        require(success, "Withdrawal failed");
    }

    /**
     * @notice Get contract balance
     */
    function getContractBalance() external view returns (uint256) {
        return address(this).balance;
    }

    /**
     * @notice Get payment status for a ride
     * @param rideId ID of the ride
     * @return status Payment status string
     * @return fare Total fare amount
     * @return platformFee Platform fee amount
     * @return driverPayment Amount driver receives
     * @return refundAmount Refund amount if cancelled
     */
    function getPaymentStatus(uint256 rideId) external view returns (
        string memory status,
        uint256 fare,
        uint256 platformFee,
        uint256 driverPayment,
        uint256 refundAmount
    ) {
        RideRequest memory ride = rides[rideId];
        fare = ride.fare;
        platformFee = (fare * platformFeePercent) / 100;
        driverPayment = fare - platformFee;

        if (ride.status == RideStatus.Open) {
            status = "FUNDS_HELD_IN_ESCROW";
            refundAmount = fare;
        } else if (ride.status == RideStatus.Assigned) {
            status = "DRIVER_ACCEPTED_FUNDS_LOCKED";
            refundAmount = fare - (fare * cancellationFeePercent) / 100;
        } else if (ride.status == RideStatus.InProgress) {
            status = "RIDE_IN_PROGRESS_PENDING_CONFIRMATION";
            refundAmount = 0;
        } else if (ride.status == RideStatus.Completed) {
            status = "PAYMENT_RELEASED_TO_DRIVER";
            refundAmount = 0;
        } else if (ride.status == RideStatus.Cancelled) {
            status = "RIDE_CANCELLED_REFUND_ISSUED";
            refundAmount = fare - (fare * cancellationFeePercent) / 100;
        } else if (ride.status == RideStatus.Disputed) {
            status = "DISPUTE_PENDING_RESOLUTION";
            refundAmount = 0;
        } else {
            status = "UNKNOWN";
            refundAmount = 0;
        }
    }

    // Fallback to receive ETH
    receive() external payable {}
}
