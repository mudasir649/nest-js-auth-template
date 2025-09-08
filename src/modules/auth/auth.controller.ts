import {
  Controller,
  Body,
  Get,
  Post,
  UseGuards,
  Headers,
  UnauthorizedException,
  Request,
  InternalServerErrorException,
  ConflictException,
  BadRequestException,
} from '@nestjs/common';
import { AuthService } from './auth.service';
import type { AuthenticatedUser } from './auth.service';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';
import { RefreshTokenDto } from './dto/refresh-token.dto';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { ApiTags, ApiOperation, ApiResponse, ApiHeader } from '@nestjs/swagger';
import { Request as ExpressRequest } from 'express';

type RequestWithUser = ExpressRequest & { user?: { userId?: string } };

@ApiTags('Authentication')
@Controller('auth')
export class AuthController {
  constructor(private authService: AuthService) {}

  @ApiOperation({ summary: 'Register new user' })
  @ApiResponse({ status: 201, description: 'User successfully registered' })
  @ApiResponse({
    status: 400,
    description: 'Bad request - Missing required fields',
  })
  @ApiResponse({ status: 409, description: 'Conflict - User already exists' })
  @ApiHeader({
    name: 'deviceId',
    description: 'Unique device identifier',
    required: true,
  })
  @ApiHeader({
    name: 'deviceToken',
    description: 'Device token for push notifications',
    required: false,
  })
  @Post('register')
  async register(
    @Body() registerDto: RegisterDto,
    @Headers('deviceId') deviceId: string,
    @Headers('deviceToken') deviceToken?: string,
  ) {
    try {
      if (!deviceId) {
        throw new UnauthorizedException('Device ID is required');
      }

      const result = await this.authService.register(
        registerDto,
        deviceId,
        deviceToken,
      );

      return {
        success: true,
        message: 'Registration successful',
        ...result,
      };
    } catch (error) {
      // Re-throw specific NestJS exceptions
      if (
        error instanceof UnauthorizedException ||
        error instanceof ConflictException ||
        error instanceof BadRequestException
      ) {
        throw error;
      }

      // For other errors, throw a generic exception
      throw new InternalServerErrorException('Registration failed');
    }
  }

  @ApiOperation({ summary: 'User login' })
  @ApiResponse({ status: 200, description: 'User successfully logged in' })
  @ApiResponse({
    status: 401,
    description: 'Unauthorized - Invalid credentials or missing device ID',
  })
  @ApiHeader({
    name: 'deviceId',
    description: 'Unique device identifier',
    required: true,
  })
  @ApiHeader({
    name: 'deviceToken',
    description: 'Device token for push notifications',
    required: false,
  })
  @Post('login')
  async login(
    @Body() loginDto: LoginDto,
    @Headers('deviceId') deviceId: string,
    @Headers('deviceToken') deviceToken?: string,
  ) {
    try {
      // Validate device ID
      if (!deviceId) {
        throw new UnauthorizedException('Device ID is required');
      }

      // Validate user credentials
      const user: AuthenticatedUser = await this.authService.validateUser(
        loginDto.email,
        loginDto.password,
      );
      if (!user) {
        throw new UnauthorizedException('Invalid credentials');
      }

      // Generate tokens and complete login
      const result = await this.authService.login(user, deviceId, deviceToken);

      return {
        success: true,
        message: 'Login successful',
        ...result,
      };
    } catch (error) {
      // Log the error but don't expose sensitive details
      if (error instanceof Error) {
        console.error(`Login failed: ${error.message}`);
      } else {
        console.error('Login failed:', error);
      }

      // Re-throw NestJS exceptions as-is
      if (error instanceof UnauthorizedException) {
        throw error;
      }

      // For other errors, throw a generic exception
      throw new UnauthorizedException('Authentication failed');
    }
  }

  @ApiOperation({ summary: 'Refresh access token' })
  @ApiResponse({ status: 200, description: 'Token refreshed successfully' })
  @ApiHeader({
    name: 'deviceId',
    description: 'Unique device identifier',
    required: true,
  })
  @Post('refresh')
  async refreshToken(
    @Body() refreshTokenDto: RefreshTokenDto,
    @Headers('deviceId') deviceId: string,
  ) {
    return this.authService.refreshToken(
      refreshTokenDto.refreshToken,
      deviceId,
    );
  }

  @ApiOperation({ summary: 'User logout' })
  @ApiResponse({ status: 200, description: 'User successfully logged out' })
  @ApiHeader({
    name: 'deviceId',
    description: 'Unique device identifier',
    required: true,
  })
  @UseGuards(JwtAuthGuard)
  @Post('logout')
  async logout(
    @Request() req: RequestWithUser,
    @Headers('deviceId') deviceId: string,
  ) {
    try {
      if (!deviceId) {
        throw new UnauthorizedException('Device ID is required');
      }

      await this.authService.logout(req.user?.userId as string, deviceId);

      return {
        success: true,
        message: 'Logged out successfully',
      };
    } catch (error) {
      if (error instanceof Error) {
        console.error(`Logout failed: ${error.message}`);
      } else {
        console.error('Logout failed:', error);
      }
      throw new UnauthorizedException('Logout failed');
    }
  }

  @ApiOperation({ summary: 'Get current user profile' })
  @ApiResponse({ status: 200, description: 'Returns the current user profile' })
  @ApiResponse({
    status: 401,
    description: 'Unauthorized - Invalid session or missing device ID',
  })
  @ApiResponse({ status: 404, description: 'User not found' })
  @ApiHeader({
    name: 'deviceId',
    description: 'Unique device identifier',
    required: true,
  })
  @UseGuards(JwtAuthGuard)
  @Get('profile')
  async getProfile(
    @Request() req: RequestWithUser,
    @Headers('device-id') deviceId: string,
  ) {
    if (!deviceId) {
      throw new UnauthorizedException('Device ID is required');
    }

    if (!req.user || !req.user.userId) {
      throw new UnauthorizedException('User not authenticated');
    }

    return this.authService.getProfile(req.user.userId, deviceId);
  }
}
