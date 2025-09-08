import {
  Injectable,
  NotFoundException,
  ConflictException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import * as bcrypt from 'bcryptjs';
import { User, UserDocument } from './schemas/user.schema';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { UpdateProfileDto } from './dto/update-profile.dto';
import { PaginationQueryDto } from '../../common/dto/pagination-query.dto';
import { SessionDocument } from '../auth/schemas/session.schema';
import { CreateAdminDto } from './dto/create-admin.dto';

@Injectable()
export class UsersService {
  constructor(
    @InjectModel(User.name) private userModel: Model<UserDocument>,
    @InjectModel('Session') private sessionModel: Model<SessionDocument>,
  ) {}

  async findAll(paginationQuery: PaginationQueryDto) {
    const {
      limit = 10,
      offset = 0,
      sortBy = 'createdAt',
      order = 'desc',
    } = paginationQuery;

    // Validate sortBy to prevent NoSQL injection
    const allowedSortFields = [
      'createdAt',
      'email',
      'firstName',
      'lastName',
      'updatedAt',
    ];
    const validSortBy = allowedSortFields.includes(sortBy)
      ? sortBy
      : 'createdAt';

    const users = await this.userModel
      .find({ role: 'user' })
      .select('-password')
      .sort({ [validSortBy]: order === 'asc' ? 1 : -1 })
      .skip(offset)
      .limit(limit)
      .exec();

    const total = await this.userModel.countDocuments().exec();

    return {
      data: users,
      meta: {
        total,
        limit,
        offset,
      },
    };
  }

  async findAdminUsers() {
    const adminUser = await this.userModel
      .find({ role: 'admin' })
      .select('-password');
    return adminUser;
  }

  async findOne(id: string) {
    try {
      // Fix bug: findById should not use object with id property
      const user = await this.userModel.findById(id).select('-password').exec();
      if (!user) {
        throw new NotFoundException(`User with ID ${id} not found`);
      }
      return user;
    } catch (error) {
      if (error instanceof Error && error?.name === 'CastError') {
        throw new NotFoundException(`Invalid user ID format: ${id}`);
      }
      throw error;
    }
  }

  async findByEmail(email: string) {
    return this.userModel.findOne({ email }).exec();
  }

  async create(createUserDto: CreateUserDto) {
    const { email, password } = createUserDto;

    const existingUser = await this.userModel.findOne({ email }).exec();
    if (existingUser) {
      throw new ConflictException('User with this email already exists');
    }

    // hash password
    const hashPassword = await bcrypt.hash(password, 10);

    // create new user
    const newUser = await this.userModel.create({
      ...createUserDto,
      password: hashPassword,
    });

    // remove password from response
    const { ...result } = newUser.toObject();
    return result;
  }

  async createAdmin(createAdminDto: CreateAdminDto) {
    const { email, password, role } = createAdminDto;

    const existingAdmin = await this.userModel.findOne({ email, role }).exec();
    if (existingAdmin) {
      throw new ConflictException('Admin with email already exists.');
    }

    const hashPassword = await bcrypt.hash(password, 10);

    const newAdmin = await this.userModel.create({
      ...createAdminDto,
      password: hashPassword,
    });

    const { ...result } = newAdmin.toObject();

    return result;
  }

  async update(id: string, updateUserDto: UpdateUserDto) {
    try {
      // check if user exists
      const user = await this.userModel.findById(id).exec();
      if (!user) {
        throw new NotFoundException(`User with ID ${id} not found`);
      }

      // If email is being updated, check if it's already taken
      if (updateUserDto.email && updateUserDto.email !== user.email) {
        const existingUser = await this.userModel
          .findOne({ email: updateUserDto.email })
          .exec();
        if (existingUser) {
          throw new ConflictException('User with this email already exists');
        }
      }

      // If password is being updated, hash it
      if (updateUserDto.password) {
        updateUserDto.password = await bcrypt.hash(updateUserDto.password, 10);
      }

      // update user - fix typo in select field
      const updatedUser = await this.userModel
        .findByIdAndUpdate(id, updateUserDto, { new: true })
        .select('-password')
        .exec();

      return updatedUser;
    } catch (error) {
      if (error instanceof Error && error?.name === 'CastError') {
        throw new NotFoundException(`Invalid user ID format: ${id}`);
      }
      throw error;
    }
  }

  async updateProfile(userId: string, updateProfileDto: UpdateProfileDto) {
    try {
      const user = await this.userModel.findById(userId).exec();
      if (!user) {
        throw new NotFoundException('User not found.');
      }

      const updatedUser = await this.userModel
        .findByIdAndUpdate(
          userId,
          {
            firstName: updateProfileDto.firstName,
            lastName: updateProfileDto.lastName,
            phoneNumber: updateProfileDto.phoneNumber,
            address: updateProfileDto.address,
            profilePicture: updateProfileDto.profilePicture,
          },
          { new: true },
        )
        .select('-password')
        .exec();

      return updatedUser;
    } catch (error) {
      if (error instanceof Error && error?.name === 'CastError') {
        throw new NotFoundException(`Invalid user ID format: ${userId}`);
      }
      throw error;
    }
  }

  async remove(id: string) {
    try {
      const result = await this.userModel.findByIdAndDelete(id).exec();
      if (!result) {
        throw new NotFoundException(`User with ID ${id} not found.`);
      }
      return { success: true, message: 'User deleted successfully' };
    } catch (error) {
      if (error instanceof Error && error?.name === 'CastError') {
        throw new NotFoundException(`Invalid user ID format: ${id}`);
      }
      throw error;
    }
  }

  async getUserDevices(userId: string) {
    const sessions = await this.sessionModel
      .find({
        userId: userId,
        isActive: true,
      })
      .exec();

    return {
      success: true,
      devices: sessions.map((session) => ({
        deviceId: session.deviceId,
        lastActive: session.updatedAt,
        // Other device info
      })),
    };
  }
}
