import * as THREE from 'three';

/**
 * Utility: Compute a quaternion that rotates shoulder's current rest direction (to its elbow)
 * downwards along -Y (arms at the body's side). This adapts to any incoming T-pose orientation.
 * @param {Map<string, THREE.Vector3>} markerPositions - A map of bone names to their local positions.
 * @param {string} shoulderName - The name of the shoulder bone.
 * @param {string} elbowName - The name of the elbow bone.
 * @returns {THREE.Quaternion} - The calculated quaternion.
 */
export function makeArmDownQuaternion(markerPositions, shoulderName, elbowName) {
    const s = markerPositions.get(shoulderName);
    const e = markerPositions.get(elbowName);
    if (!s || !e) return new THREE.Quaternion(); // identity fallback

    const currentDir = e.clone().sub(s).normalize();   // Shoulder -> Elbow direction in rest pose
    const downDir = new THREE.Vector3(0, -1, 0);       // Desired arm direction
    // Rotate from currentDir to downDir
    const q = new THREE.Quaternion().setFromUnitVectors(currentDir, downDir);
    return q;
};

/**
 * Calculates a safe abduction angle for an arm to prevent clipping with the torso.
 * Uses raycasting to find the torso and calculates an angle to clear it.
 * @param {string} side - 'left' or 'right'.
 * @param {Map<string, THREE.Vector3>} markerPositions - Local space marker positions.
 * @param {THREE.Mesh} mesh - The character mesh to raycast against.
 * @returns {number} The calculated abduction angle in radians.
 */
export function calculateArmAbduction(side, markerPositions, mesh) {
    const shoulderName = `${side}_shoulder`;
    const elbowName = `${side}_elbow`;
    const hipName = `${side}_hip`;

    const shoulderPos = markerPositions.get(shoulderName);
    const elbowPos = markerPositions.get(elbowName);
    const hipPos = markerPositions.get(hipName);
    const fallbackAngle = Math.PI / 18; // 10 degrees

    if (!shoulderPos || !elbowPos || !hipPos || !mesh || !mesh.geometry) {
        return fallbackAngle;
    }

    const armLength = shoulderPos.distanceTo(elbowPos);
    
    // We can't raycast against a non-indexed buffer geometry with BVH.
    // So, we ensure it's indexed.
    if (!mesh.geometry.index) {
        // This is a simple case, but a proper solution might need to create a true index.
        // For now, if it's not indexed, we can't reliably use BVH, so we fallback.
        console.warn("Cannot calculate arm abduction: mesh geometry is not indexed.");
        return fallbackAngle;
    }
    
    // Raycast direction is from shoulder horizontally inward towards the body's centerline.
    const raycaster = new THREE.Raycaster();
    const rayOrigin = shoulderPos.clone();
    
    // Direction is horizontally inward.
    const direction = new THREE.Vector3(side === 'left' ? 1 : -1, 0, 0);

    // Give a small offset so the ray doesn't start exactly on the shoulder's surface.
    rayOrigin.add(direction.clone().multiplyScalar(0.01)); 

    raycaster.set(rayOrigin, direction);
    raycaster.far = armLength;

    // Use a temporary mesh with BVH for faster raycasting
    const tempMesh = new THREE.Mesh(mesh.geometry);
    const intersects = raycaster.intersectObject(tempMesh, false);
    
    // Dispose of the temporary geometry if it was cloned. Here we just share it.
    
    if (intersects.length > 0) {
        const hitPoint = intersects[0].point;
        const collisionDistance = rayOrigin.distanceTo(hitPoint);

        // We have a collision. Calculate the angle needed to clear it.
        // The arm is the hypotenuse, the collision distance is the adjacent side of a right triangle.
        // We need to find the angle `theta` such that the arm clears the torso.
        // We use asin(opposite / hypotenuse). The opposite side is the distance from shoulder to torso.
        if (collisionDistance < armLength && collisionDistance > 0.01) {
             // Add a small clearance buffer to the distance
            const clearance = 0.05; // 5cm buffer
            const requiredDistance = Math.min(collisionDistance + clearance, armLength);
            
            const angle = Math.asin(requiredDistance / armLength);

            // Return a slightly larger angle to be safe, capped at 45 degrees.
            return Math.min(angle * 1.2, Math.PI / 4);
        }
    }

    // No intersection found, use a default small angle.
    return fallbackAngle;
}