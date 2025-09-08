import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEmail,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  MinLength,
} from 'class-validator';

export class CreateAdminDto {
  @ApiProperty({ example: 'user@example.com' })
  @IsEmail()
  @IsNotEmpty()
  email: string;

  @ApiProperty({ example: 'securePassword123' })
  @IsString()
  @IsNotEmpty()
  @MinLength(8)
  password: string;

  @ApiProperty({ example: 'Joe' })
  @IsString()
  @IsNotEmpty()
  firstName: string;

  @ApiProperty({ example: 'Doe' })
  @IsString()
  @IsNotEmpty()
  lastName: string;

  @ApiProperty({ enum: ['user', 'admin'], default: 'user' })
  @IsEnum(['user', 'admin', 'provider'])
  @IsOptional()
  role: string;

  @ApiProperty({ enum: ['active', 'inactive', 'suspended'], default: 'active' })
  @IsEnum(['active', 'inactive', 'suspended'])
  @IsOptional()
  status: string;

  @ApiPropertyOptional({ example: '+13537727' })
  @IsOptional()
  @IsString()
  phoneNumber: string;
}
