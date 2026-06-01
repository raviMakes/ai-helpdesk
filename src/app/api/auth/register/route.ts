import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import prisma from "@/lib/db";
import { hashPassword, signToken } from "@/lib/auth";
import { logAction } from "@/lib/audit";
import { Role } from "@prisma/client";

const registerSchema = z.object({
  name: z.string().min(2, "Name must be at least 2 characters"),
  email: z.string().email("Invalid email address"),
  password: z.string().min(6, "Password must be at least 6 characters"),
  role: z.nativeEnum(Role).optional().default(Role.CUSTOMER),
  orgName: z.string().min(2, "Organization name must be at least 2 characters").optional(),
  orgId: z.string().uuid().optional(),
});

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const validatedData = registerSchema.parse(body);

    // Verify user doesn't already exist
    const existingUser = await prisma.user.findUnique({
      where: { email: validatedData.email },
    });

    if (existingUser) {
      return NextResponse.json(
        { error: "User with this email already exists" },
        { status: 400 }
      );
    }

    let organizationId: string;

    // Handle Organization creation or association
    if (validatedData.orgId) {
      const existingOrg = await prisma.organization.findUnique({
        where: { id: validatedData.orgId },
      });
      if (!existingOrg) {
        return NextResponse.json(
          { error: "Specified organization not found" },
          { status: 400 }
        );
      }
      organizationId = validatedData.orgId;
    } else {
      // Create new organization
      const newOrgName = validatedData.orgName || `${validatedData.name}'s Org`;
      const newOrg = await prisma.organization.create({
        data: { name: newOrgName },
      });
      organizationId = newOrg.id;
    }

    // Force the first user of a new organization to be an ADMIN if role is not specified
    let userRole = validatedData.role;
    if (!validatedData.orgId && !body.role) {
      userRole = Role.ADMIN;
    }

    // Create user
    const passwordHash = hashPassword(validatedData.password);
    const newUser = await prisma.user.create({
      data: {
        name: validatedData.name,
        email: validatedData.email,
        password: passwordHash,
        role: userRole,
        organizationId,
      },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        organizationId: true,
        createdAt: true,
      },
    });

    // Write audit log
    await logAction(newUser.id, "USER_REGISTER", {
      userId: newUser.id,
      email: newUser.email,
      role: newUser.role,
      organizationId: newUser.organizationId,
    });

    // Generate JWT token
    const token = signToken({
      userId: newUser.id,
      email: newUser.email,
      role: newUser.role,
      organizationId: newUser.organizationId,
    });

    const response = NextResponse.json({
      message: "Registration successful",
      user: newUser,
      token,
    });

    // Set token cookie
    response.cookies.set({
      name: "token",
      value: token,
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      maxAge: 7 * 24 * 60 * 60, // 7 days
      path: "/",
    });

    return response;
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.issues[0].message }, { status: 400 });
    }
    console.error("[Register Error]:", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}
