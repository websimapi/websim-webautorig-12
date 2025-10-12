import * as THREE from 'three';
import { MeshBVH, MeshBVHVisualizer } from 'three-mesh-bvh';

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

    // Ensure geometry has a BVH for efficient raycasting.
    if (!mesh.geometry.boundsTree) {
        mesh.geometry.boundsTree = new MeshBVH(mesh.geometry);
    }

    const armLength = shoulderPos.distanceTo(elbowPos);
    
    // Raycast direction is from shoulder horizontally inward towards the body's centerline.
    const raycaster = new THREE.Raycaster();
    // Use the boundsTree for intersection checks.
    raycaster.firstHitOnly = true;
    
    const rayOrigin = shoulderPos.clone();
    
    // Direction is horizontally inward.
    const direction = new THREE.Vector3(side === 'left' ? 1 : -1, 0, 0);

    // Give a small offset so the ray doesn't start exactly on the shoulder's surface.
    rayOrigin.add(direction.clone().multiplyScalar(0.01)); 

    raycaster.set(rayOrigin, direction);
    raycaster.far = armLength * 0.8; // Don't need to check full arm length

    const intersects = raycaster.intersectObject(mesh, true);
    
    if (intersects.length > 0) {
        const hitPoint = intersects[0].point;
        // project hitPoint onto the ray direction to get accurate collision distance
        const vecToHit = hitPoint.clone().sub(rayOrigin);
        const collisionDistance = vecToHit.dot(direction);

        // We have a collision. Calculate the angle needed to clear it.
        if (collisionDistance > 0.01 && collisionDistance < armLength) {
            // Add a small clearance buffer to the distance
            const clearance = 0.05; // 5cm buffer
            const requiredDistance = Math.min(collisionDistance + clearance, armLength);
            
            // asin(opposite / hypotenuse)
            const angle = Math.asin(requiredDistance / armLength);

            // Return a slightly larger angle to be safe, capped at 45 degrees.
            return Math.min(angle * 1.2, Math.PI / 4);
        }
    }

    // No intersection found, use a default small angle.
    return fallbackAngle;
}