import { NextRequest, NextResponse } from 'next/server';
import db from '@/lib/db';
import { getCurrentUser, ensureBranchAccess } from '@/lib/auth/session';
import { getAppBaseUrl } from '@/lib/app-url';
import { generateMagicLink } from '@/lib/magic-links/utils';
import { generateQRCode, QR_SIZE_NORMAL } from '@/lib/magic-links/qr-code';

/**
 * POST /api/magic-links/generate
 *
 * Generate a magic link with QR code for customer booking access.
 * Requires receptionist authentication.
 *
 * This endpoint allows authenticated receptionists to create magic links
 * for walk-in customers. Each link is:
 * - Single-use (marked as used after booking creation)
 * - Time-limited (expires after 24 hours)
 * - Branch-specific (tied to receptionist's branch)
 * - Optionally trackable with customer info
 *
 * Security Features:
 * - Authentication required via session
 * - Branch access validation (receptionists can only create links for their branch)
 * - Cryptographically secure token generation (128 characters)
 * - Generic error messages (prevents information disclosure)
 *
 * Request Body:
 * {
 *   "branchCode": string,           // Required - Branch identifier (e.g., "MAIN")
 *   "customerName"?: string,        // Optional - Customer name for tracking
 *   "customerMessenger"?: string,   // Optional - Messenger handle (e.g., "m.me/username")
 *   "qrSize"?: number              // Optional - QR size in pixels (default: 300)
 * }
 *
 * Success Response (201):
 * {
 *   "success": true,
 *   "data": {
 *     "link": {
 *       "id": number,
 *       "token": string,
 *       "url": string,              // Full magic link URL
 *       "expiresAt": string        // ISO 8601 timestamp
 *     },
 *     "qrCode": string              // Base64 data URL (data:image/png;base64,...)
 *   }
 * }
 *
 * Error Responses:
 * 400 - { error: string, code: "MISSING_FIELDS" | "INVALID_MESSENGER" }
 * 401 - { error: string, code: "UNAUTHORIZED" }
 * 403 - { error: string, code: "INVALID_BRANCH" }
 * 500 - { error: string, code: "SERVER_ERROR" }
 *
 * @example
 * // Create magic link for walk-in customer
 * const response = await fetch('/api/magic-links/generate', {
 *   method: 'POST',
 *   headers: { 'Content-Type': 'application/json' },
 *   body: JSON.stringify({
 *     branchCode: 'MAIN',
 *     customerName: 'John Doe',
 *     customerMessenger: 'm.me/johndoe'
 *   })
 * });
 *
 * @example
 * // Create magic link with custom QR size
 * const response = await fetch('/api/magic-links/generate', {
 *   method: 'POST',
 *   headers: { 'Content-Type': 'application/json' },
 *   body: JSON.stringify({
 *     branchCode: 'MAIN',
 *     qrSize: 500  // Fullscreen size
 *   })
 * });
 */
export async function POST(request: NextRequest) {
  try {
    // 1. Authentication - Verify user is logged in
    const user = await getCurrentUser(request);

    if (!user) {
      return NextResponse.json(
        {
          error: 'Authentication required',
          code: 'UNAUTHORIZED',
        },
        { status: 401 }
      );
    }

    // 2. Parse and validate request body
    const body = await request.json();
    const { branchCode, customerName, customerMessenger, qrSize } = body;

    // Validate required fields
    if (!branchCode || typeof branchCode !== 'string' || branchCode.trim() === '') {
      return NextResponse.json(
        {
          error: 'Missing required field: branchCode',
          code: 'MISSING_FIELDS',
        },
        { status: 400 }
      );
    }

    // Normalize branch code
    const normalizedBranchCode = branchCode.toUpperCase().trim();

    // 3. Branch access validation - Ensure user can only access their branch
    if (!ensureBranchAccess(user, normalizedBranchCode)) {
      return NextResponse.json(
        {
          error: 'Cannot access data from different branch',
          code: 'INVALID_BRANCH',
        },
        { status: 403 }
      );
    }

    // A platform admin can open a deactivated branch, but its links wouldn't work.
    const branch = await db.query('SELECT is_active FROM branches WHERE branch_code = $1', [normalizedBranchCode]);
    if (branch.rows[0]?.is_active === false) {
      return NextResponse.json(
        { error: "This branch is deactivated, so its booking links wouldn't work", code: 'BRANCH_INACTIVE' },
        { status: 403 }
      );
    }

    // 4. Optional fields. The messenger pattern mirrors the valid_messenger
    // CHECK constraint, so a bad value is a 400 here instead of a 500 from the DB.
    if (customerName && (typeof customerName !== 'string' || customerName.length > 100)) {
      return NextResponse.json(
        { error: 'Customer name must be at most 100 characters', code: 'INVALID_NAME' },
        { status: 400 }
      );
    }
    if (
      customerMessenger &&
      (typeof customerMessenger !== 'string' ||
        !/^(https?:\/\/)?(m\.me|fb\.com|facebook\.com)\/[A-Za-z0-9._-]+$/i.test(customerMessenger))
    ) {
      return NextResponse.json(
        {
          error: 'Messenger must look like m.me/username or fb.com/username',
          code: 'INVALID_MESSENGER',
        },
        { status: 400 }
      );
    }

    // 5. Base URL: NEXT_PUBLIC_APP_URL if set, otherwise the request's host
    const baseUrl = getAppBaseUrl(request);

    // 6. Generate magic link
    const link = await generateMagicLink({
      branchCode: normalizedBranchCode,
      customerName: customerName || undefined,
      customerMessenger: customerMessenger || undefined,
      createdBy: user.userId,
      baseUrl,
    });

    // 7. Generate QR code
    const qrCode = await generateQRCode(link.url, {
      // Clamped: an unbounded size lets any logged-in user make the server render a huge PNG.
      size: Math.min(Math.max(Number(qrSize) || QR_SIZE_NORMAL, 100), 1000),
    });

    // 8. Return success response
    return NextResponse.json(
      {
        success: true,
        data: {
          link: {
            id: link.id,
            token: link.token,
            url: link.url,
            expiresAt: link.expiresAt.toISOString(),
          },
          qrCode,
        },
      },
      { status: 201 }
    );
  } catch (err: unknown) {
    console.error('Magic link generation error:', err);

    // Security: Don't expose internal error details to client
    // Never log tokens or sensitive information
    return NextResponse.json(
      {
        error: 'An error occurred while generating the magic link. Please try again.',
        code: 'SERVER_ERROR',
      },
      { status: 500 }
    );
  }
}
