
import {
  IsEmail,
  IsOptional,
  IsString,
  Length,
  Matches,
  MinLength,
} from 'class-validator';

export class RegisterDto {
  @IsEmail()
  email: string;

  @IsString()
  @MinLength(10)
  password: string;
}

export class LoginDto {
  @IsEmail()
  email: string;

  @IsString()
  password: string;

  @IsOptional()
  @IsString()
  @Length(6, 6)
  @Matches(/^\d{6}$/)
  otp?: string;
}

export class RefreshDto {
  @IsString()
  refreshToken: string;
}

export class OtpDto {
  @IsString()
  @Matches(/^\d{6}$/)
  otp: string;
}
