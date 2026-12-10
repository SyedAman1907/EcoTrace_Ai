import { DeliveryMode, Role, WasteBatchStatus } from '@prisma/client';
import { BadRequestError, ForbiddenError } from '../../utils/errors';

const ALLOWED_TRANSITIONS: Record<WasteBatchStatus, WasteBatchStatus[]> = {
  REGISTERED: ['CLASSIFIED', 'PICKUP_REQUESTED', 'IN_TRANSIT', 'MANUAL_REVIEW', 'CANCELLED'],
  CLASSIFIED: ['PICKUP_REQUESTED', 'IN_TRANSIT', 'RECEIVED', 'MANUAL_REVIEW', 'CANCELLED'],
  PICKUP_REQUESTED: ['COLLECTOR_ASSIGNED', 'PICKUP_SCHEDULED', 'MANUAL_REVIEW', 'CANCELLED'],
  COLLECTOR_ASSIGNED: ['PICKUP_SCHEDULED', 'COLLECTED', 'PICKUP_FAILED', 'MANUAL_REVIEW', 'CANCELLED'],
  PICKUP_SCHEDULED: ['COLLECTED', 'PICKUP_FAILED', 'MANUAL_REVIEW', 'CANCELLED'],
  PICKUP_FAILED: ['PICKUP_REQUESTED', 'COLLECTOR_ASSIGNED', 'PICKUP_SCHEDULED', 'CANCELLED'],
  COLLECTED: ['IN_TRANSIT', 'RECEIVED', 'MANUAL_REVIEW'],
  IN_TRANSIT: ['RECEIVED', 'MANUAL_REVIEW'],
  RECEIVED: ['PROCESSING', 'REJECTED', 'MANUAL_REVIEW'],
  PROCESSING: ['RECYCLED', 'PARTIALLY_RECYCLED', 'REJECTED', 'MANUAL_REVIEW'],
  PARTIALLY_RECYCLED: ['RECYCLED', 'REWARD_CREDITED', 'PROCESSING'],
  RECYCLED: ['REWARD_CREDITED'],
  REWARD_CREDITED: [],
  MANUAL_REVIEW: [
    'CLASSIFIED',
    'PICKUP_REQUESTED',
    'COLLECTOR_ASSIGNED',
    'RECEIVED',
    'PROCESSING',
    'RECYCLED',
    'REJECTED',
    'CANCELLED',
  ],
  REJECTED: [],
  CANCELLED: [],
};

const ROLE_ALLOWED_TARGETS: Record<Role, WasteBatchStatus[]> = {
  CONTRIBUTOR: ['CLASSIFIED', 'PICKUP_REQUESTED', 'IN_TRANSIT', 'CANCELLED'],
  COLLECTOR: ['PICKUP_SCHEDULED', 'COLLECTED', 'IN_TRANSIT', 'PICKUP_FAILED'],
  RECYCLING_CENTER: [
    'RECEIVED',
    'PROCESSING',
    'RECYCLED',
    'PARTIALLY_RECYCLED',
    'REJECTED',
    'REWARD_CREDITED',
  ],
  ADMIN: Object.keys(ALLOWED_TRANSITIONS) as WasteBatchStatus[],
};

export function validateStateTransition(
  currentStatus: WasteBatchStatus,
  nextStatus: WasteBatchStatus,
  actorRole: Role,
  deliveryMode: DeliveryMode
): void {
  if (currentStatus === nextStatus) {
    throw new BadRequestError(`Batch is already in status ${currentStatus}`);
  }

  const allowedNext = ALLOWED_TRANSITIONS[currentStatus] || [];
  if (!allowedNext.includes(nextStatus)) {
    throw new BadRequestError(
      `Invalid lifecycle transition from ${currentStatus} to ${nextStatus}`
    );
  }

  if (
    deliveryMode === 'SELF_DELIVERY' &&
    ['PICKUP_REQUESTED', 'COLLECTOR_ASSIGNED', 'PICKUP_SCHEDULED', 'PICKUP_FAILED'].includes(
      nextStatus
    )
  ) {
    throw new BadRequestError(
      `Status ${nextStatus} is not valid for SELF_DELIVERY batches`
    );
  }

  const roleTargets = ROLE_ALLOWED_TARGETS[actorRole] || [];
  if (!roleTargets.includes(nextStatus)) {
    throw new ForbiddenError(
      `Role ${actorRole} is not authorized to transition batch to ${nextStatus}`
    );
  }
}

export function getAllowedTransitions(currentStatus: WasteBatchStatus): WasteBatchStatus[] {
  return ALLOWED_TRANSITIONS[currentStatus] || [];
}
