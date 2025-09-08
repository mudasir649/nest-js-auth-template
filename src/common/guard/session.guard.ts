import {
  Injectable,
  CanActivate,
  ExecutionContext,
  UnauthorizedException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Session } from '../../modules/auth/schemas/session.schema';
import { Request } from 'express';

type RequestWithUser = Request & {
  user?: {
    userId?: string;
    _id?: string;
  };
};

@Injectable()
export class SessionGuard implements CanActivate {
  constructor(
    @InjectModel(Session.name) private sessionModel: Model<Session>,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<RequestWithUser>();
    const userId = request.user?.userId ?? request.user?._id;
    const deviceId = request.get('deviceid') ?? request.get('device-id');
    const refreshToken =
      request.get('refreshtoken') ?? request.get('refresh-token');

    if (!userId || !deviceId || !refreshToken) {
      throw new UnauthorizedException('Invalid request');
    }

    const session = await this.sessionModel.findOne({
      userId: userId,
      refreshToken: refreshToken,
      deviceId: deviceId,
      isActive: true,
    });

    if (!session) {
      throw new UnauthorizedException('Session has been invalidated');
    }

    return true;
  }
}
