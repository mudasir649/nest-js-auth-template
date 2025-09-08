import {
  Injectable,
  ConflictException,
  UnauthorizedException,
  NotFoundException,
  InternalServerErrorException,
  BadRequestException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types, FilterQuery } from 'mongoose';
import * as bcrypt from 'bcryptjs';
import { User, UserDocument } from '../users/schemas/user.schema';
import { Session, SessionDocument } from './schemas/session.schema';
import { RegisterDto } from './dto/register.dto';
import { ConfigService } from '@nestjs/config';

export interface AuthenticatedUser {
  _id: Types.ObjectId;
  email: string;
  role: string;
}

@Injectable()
export class AuthService {
  constructor(
    @InjectModel(User.name) private userModel: Model<UserDocument>,
    @InjectModel(Session.name) private sessionModel: Model<SessionDocument>,
    private jwtService: JwtService,
    private configService: ConfigService,
  ) {}

  async register(
    registerDto: RegisterDto,
    deviceId: string,
    deviceToken?: string,
  ): Promise<{ access_token: string; refresh_token: string }> {
    try {
      const { email, password, firstName, lastName } = registerDto;

      // Use findOne instead of find for better performance
      const existingUser = await this.userModel.findOne({ email }).exec();
      if (existingUser) {
        throw new ConflictException('User already exists with this email.');
      }

      // Validate inputs
      if (!email || !password) {
        throw new BadRequestException('Email and password are required.');
      }

      if (!deviceId) {
        throw new BadRequestException('Device ID is required.');
      }

      // Hash password
      const hashedPassword = await bcrypt.hash(password, 10);

      // Create New User
      const newUser = await this.userModel.create({
        email,
        password: hashedPassword,
        firstName,
        lastName,
        role: 'user',
        status: 'active',
        lastLogin: new Date(),
        deviceTokens: deviceToken ? [deviceToken] : [],
      });

      // Log registration
      console.log(`New user registered: ${email} from device ${deviceId}`);

      // Generate tokens
      return this.generateTokens(
        newUser._id as Types.ObjectId,
        newUser.email,
        newUser.role,
        deviceId,
        deviceToken,
      );
    } catch (error) {
      // console.error('Registration error:', error);

      // Re-throw specific exceptions
      if (
        error instanceof ConflictException ||
        error instanceof BadRequestException
      ) {
        throw error;
      }

      // For unexpected errors, throw a generic exception
      throw new InternalServerErrorException(
        'Registration failed. Please try again later.',
      );
    }
  }

  async validateUser(
    email: string,
    password: string,
  ): Promise<AuthenticatedUser> {
    try {
      const user = await this.userModel.findOne({ email }).exec();
      if (!user) {
        throw new ConflictException('Invalid email');
      }

      const isPasswordValid = await bcrypt.compare(password, user.password);
      if (!isPasswordValid) {
        throw new ConflictException('Invalid password');
      }

      // Update last login
      user.lastLogin = new Date();
      await user.save();

      // Return only necessary, non-sensitive user fields
      return {
        _id: user._id as Types.ObjectId,
        email: user.email,
        role: user.role,
      };
    } catch (error) {
      console.error('Error validating user:', error);
      throw new UnauthorizedException(
        'Authentication failed. Invalid email or password',
      );
    }
  }

  async login(
    user: AuthenticatedUser,
    deviceId: string,
    deviceToken?: string,
  ): Promise<{ access_token: string; refresh_token: string }> {
    try {
      if (!deviceId) {
        throw new UnauthorizedException('Device ID is required');
      }

      if (!user || !user?._id) {
        throw new UnauthorizedException('Invalid user data');
      }

      // Invalidate any active sessions for this user on other devices
      await this.invalidateOtherSessions(user._id.toString(), deviceId);

      // Log login attempt
      console.log(`User ${user?.email} logged in from device ${deviceId}`);

      // Generate new tokens
      return this.generateTokens(
        user._id,
        user.email,
        user.role,
        deviceId,
        deviceToken,
      );
    } catch (error) {
      console.error('Login error:', error);
      if (error instanceof UnauthorizedException) {
        throw error;
      }
      throw new UnauthorizedException('Login failed');
    }
  }

  private async generateTokens(
    userId: Types.ObjectId,
    email: string,
    role: string,
    deviceId: string,
    deviceToken?: string,
  ) {
    // Generate access token (short-lived)
    const accessTokenPayload = {
      sub: userId,
      email,
      role,
    };

    const accessToken = this.jwtService.sign(accessTokenPayload, {
      expiresIn: this.configService.get<string>('jwt.expiration', '1m'), // short live access token
    });

    // Generate refresh token (longer-lived)
    const refreshTokenPayload = {
      sub: userId,
      type: 'refresh',
    };

    const refreshToken = this.jwtService.sign(refreshTokenPayload, {
      expiresIn: '7d',
    });

    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + 7);

    // Create session with deviceToken if provided
    const sessionData: {
      userId: Types.ObjectId;
      refreshToken: string;
      deviceId: string;
      isActive: boolean;
      expiresAt: Date;
      deviceToken?: string;
    } = {
      userId,
      refreshToken,
      deviceId,
      isActive: true,
      expiresAt,
    };

    if (deviceToken) {
      sessionData.deviceToken = deviceToken;
    }

    await this.sessionModel.create(sessionData);

    return {
      access_token: accessToken,
      refresh_token: refreshToken,
    };
  }

  async refreshToken(
    refreshToken: string,
    deviceId: string,
  ): Promise<{ access_token: string; refresh_token: string }> {
    try {
      // verify the refresh token
      const payload = this.jwtService.verify<{
        sub: string;
        type?: string;
        email?: string;
        role?: string;
      }>(refreshToken);

      // Check if the token type refresh
      if (payload.type !== 'refresh')
        throw new UnauthorizedException('Invalid token type');
      // Find the session in the database

      const session = await this.sessionModel
        .findOne({
          userId: payload.sub,
          refreshToken,
          isActive: true,
          deviceId,
        })
        .exec();

      if (!session)
        throw new UnauthorizedException('Invalid refresh token or session');

      // // Check if the token is expired
      if (new Date() > session.expiresAt) {
        // Invalidate the session
        await this.sessionModel.updateOne(
          { _id: session._id },
          { isActive: false },
        );
        throw new UnauthorizedException('Refresh token expired');
      }

      // Get the user
      type UserLean = Pick<User, 'email' | 'role'> & { _id: Types.ObjectId };
      const user = await this.userModel
        .findById(payload.sub)
        .lean<UserLean>()
        .exec();
      if (!user) throw new UnauthorizedException('User not found.');

      // Invalidate the current session
      await this.sessionModel.updateOne(
        { _id: session._id },
        { isActive: false },
      );

      // Generate new tokens
      return this.generateTokens(user._id, user.email, user.role, deviceId);
    } catch (error) {
      if (error instanceof Error) {
        console.log('error', error.message);
      } else {
        console.log('error', error);
      }
      throw new UnauthorizedException('Invalid token');
    }
  }

  async logout(userId: string, deviceId: string): Promise<void> {
    try {
      // Find the user
      const user = await this.userModel.findById(userId);
      if (!user) {
        throw new NotFoundException('User not found');
      }

      // Find the session to get the device token
      const session = await this.sessionModel.findOne({
        userId,
        deviceId,
        isActive: true,
      });

      if (session && session.deviceToken && Array.isArray(user.deviceTokens)) {
        // Remove this token from the user's deviceTokens array
        user.deviceTokens = user.deviceTokens.filter(
          (token) => token !== session.deviceToken,
        );
        await user.save();
        console.log(`Device token removed for user ${userId}`);
      }

      // Invalidate the session
      if (session) {
        session.isActive = false;
        await session.save();
        console.log(
          `Session invalidated for user ${userId} on device ${deviceId}`,
        );
      }
    } catch (error) {
      console.error('Error during logout:', error);
      throw error;
    }
  }

  async invalidateOtherSessions(
    userId: string,
    currentDeviceId?: string,
  ): Promise<void> {
    const query: FilterQuery<SessionDocument> = { userId, isActive: true };

    // If the device Id is provided, only invalidate session from other devices
    if (currentDeviceId) {
      query.deviceId = { $ne: currentDeviceId };
    }
    // Find and invalidate all active sessions for this user (optionally excluding current device)
    await this.sessionModel.updateMany(query, {
      isActive: false,
      updatedAt: new Date(),
    });
  }

  async validateToken(token: string, deviceId?: string): Promise<any> {
    try {
      const payload = this.jwtService.verify<{
        sub: string;
        type?: string;
        email?: string;
        role?: string;
      }>(token);

      // for access tokens, we need to check if there's an active session
      if (!payload.type || payload.type !== 'refresh') {
        const user = await this.userModel.findById(payload.sub).exec();
        if (!user) {
          return null;
        }

        // Check if there's an active session for this device
        if (deviceId) {
          const activeSession = await this.sessionModel
            .findOne({
              userId: payload.sub,
              deviceId: deviceId,
              isActive: true,
            })
            .exec();

          if (!activeSession) {
            return null;
          }
        }

        return {
          userId: payload.sub,
          email: payload.email,
          role: payload.role,
        };
      }

      return null;
    } catch {
      return null;
    }
  }

  async getProfile(
    userId: string,
    deviceId: string,
  ): Promise<{ success: boolean; user: Record<string, unknown> }> {
    try {
      // Validate inputs
      if (!userId) {
        throw new UnauthorizedException('User ID is required');
      }

      if (!deviceId) {
        throw new UnauthorizedException('Device ID is required');
      }

      // Check if the device is authorized for this user
      const session = await this.sessionModel
        .findOne({
          userId,
          deviceId,
          isActive: true,
        })
        .exec();

      if (!session) {
        throw new UnauthorizedException('Invalid session for this device');
      }

      // Find the user by ID as a plain object
      const userDoc = await this.userModel.findById(userId).lean().exec();

      if (!userDoc) {
        throw new NotFoundException('User not found');
      }

      // Remove sensitive data without introducing unused vars
      const safeUser = { ...(userDoc as Record<string, unknown>) };
      delete (safeUser as Record<string, unknown>).password;

      // Log profile access
      console.log(`User ${userId} profile accessed from device ${deviceId}`);

      // Return user data without password
      return {
        success: true,
        user: safeUser,
      };
    } catch (error) {
      console.error('Error retrieving user profile:', error);

      if (
        error instanceof UnauthorizedException ||
        error instanceof NotFoundException
      ) {
        throw error;
      }

      throw new InternalServerErrorException('Failed to retrieve user profile');
    }
  }
}
