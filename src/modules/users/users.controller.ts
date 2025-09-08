import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Body,
  Param,
  UseGuards,
  Query,
  InternalServerErrorException,
  ConflictException,
  Request,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
} from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from 'src/common/guard/roles.guard';
import { SessionGuard } from 'src/common/guard/session.guard';
import { Roles } from 'src/common/decorators/roles.decorator';
import { UsersService } from './users.service';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { UpdateProfileDto } from './dto/update-profile.dto';
import { PaginationQueryDto } from '../../common/dto/pagination-query.dto';
import { CreateAdminDto } from './dto/create-admin.dto';

// Define interface for authenticated request
interface AuthenticatedRequest extends Request {
  user: {
    userId: string;
    email?: string;
    role?: string;
    // Add other user properties as needed
  };
}

@ApiTags('Users')
@Controller('users')
@UseGuards(JwtAuthGuard, SessionGuard)
export class UsersController {
  constructor(private readonly userService: UsersService) {}

  @ApiOperation({ summary: 'Get all users' })
  @ApiResponse({ status: 200, description: 'Returns all users' })
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin')
  @Get()
  async findAll(@Query() paginationQuery: PaginationQueryDto) {
    try {
      return await this.userService.findAll(paginationQuery);
    } catch (error) {
      // Fix for line 49 - safer error message access
      const errorMessage =
        error instanceof Error ? error.message : 'Unknown error';
      throw new InternalServerErrorException(
        'Failed to retrieve users: ' + errorMessage,
      );
    }
  }

  @ApiOperation({ summary: 'Get user by ID' })
  @ApiResponse({ status: 200, description: 'Returns a user by Id' })
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin')
  @Get(':id')
  async findOne(@Param('id') id: string) {
    return await this.userService.findOne(id);
  }

  @ApiOperation({ summary: 'Create a new user (admin only)' })
  @ApiResponse({ status: 201, description: 'User successfully created' })
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin')
  @Post()
  async create(@Body() createUserDto: CreateUserDto) {
    return await this.userService.create(createUserDto);
  }

  @ApiOperation({ summary: 'Update a user (admin only)' })
  @ApiResponse({ status: 200, description: 'User successfully updated' })
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin')
  @Put(':id')
  async updateUser(
    @Param('id') id: string,
    @Body() updateUserDto: UpdateUserDto,
  ) {
    return await this.userService.update(id, updateUserDto);
  }

  @ApiOperation({ summary: 'Delete a user (admin only)' })
  @ApiResponse({ status: 200, description: 'User successfully deleted' })
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin')
  @Delete(':id')
  async remove(@Param('id') id: string) {
    return await this.userService.remove(id);
  }

  @ApiOperation({ summary: 'Get current user devices/sessions' })
  @ApiResponse({ status: 200, description: 'Returns active user devices' })
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @Get('profile/devices')
  async getUserDevices(@Request() req: AuthenticatedRequest) {
    try {
      // Fix for line 104 - proper typing and safe access
      return await this.userService.getUserDevices(req.user.userId);
    } catch (error) {
      // Fix for line 107 - safer error message access
      const errorMessage =
        error instanceof Error ? error.message : 'Unknown error';
      throw new InternalServerErrorException(
        'Failed to retrieve user devices: ' + errorMessage,
      );
    }
  }

  @ApiOperation({ summary: 'Update current user profile' })
  @ApiResponse({ status: 200, description: 'Profile successfully updated' })
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @Put('profile/update')
  async updateProfile(
    @Request() req: AuthenticatedRequest,
    @Body() updateProfileDto: UpdateProfileDto,
  ) {
    // Fix for line 122 - proper typing and safe access
    return await this.userService.updateProfile(
      req.user.userId,
      updateProfileDto,
    );
  }

  @Post('setup/initial-admin')
  @ApiOperation({ summary: 'Create initial admin' })
  @ApiResponse({ status: 201, description: 'Admin successfully created' })
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin')
  async createInitialAdmin(@Body() adminDto: CreateAdminDto) {
    // Check if any admin exists
    const adminExists = await this.userService.findAdminUsers();
    if (adminExists.length > 0) {
      throw new ConflictException('Admin already exists');
    }

    // Create first admin with special setup code
    return this.userService.createAdmin(adminDto);
  }
}
