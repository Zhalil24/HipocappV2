import axios, {
  AxiosInstance,
  AxiosRequestConfig,
  AxiosResponse,
  InternalAxiosRequestConfig,
} from 'axios';
import { BaseResponseModel } from '../models/base/baseResponseModel';
import { API_BASE_URL, getAccessToken } from './apiConfig';
import { clearSession, getFreshAccessToken, refreshSession } from './authSession';


export class BaseService {
  private axiosInstance: AxiosInstance;

  constructor() {
    const baseURL = `${API_BASE_URL}/`;
    this.axiosInstance = axios.create({
      baseURL,
      headers: {
        'Content-Type': 'application/json',
      },
    });

    this.setupInterceptors();
  }

  private setupInterceptors() {
    this.axiosInstance.interceptors.request.use(
      async (config) => {
        const token = await getFreshAccessToken();
        if (token) {
          config.headers.Authorization = `Bearer ${token}`;
        }
        return config;
      },
      (error) => Promise.reject(error)
    );

    this.axiosInstance.interceptors.response.use(
      (response) => response,
      async (error) => {
        const original = error.config as (InternalAxiosRequestConfig & { _retried?: boolean }) | undefined;
        if (error.response?.status === 401 && original && !original._retried && getAccessToken()) {
          // The access token expired early or was revoked: try once with a new one.
          original._retried = true;
          if (await refreshSession()) {
            original.headers.Authorization = `Bearer ${getAccessToken()}`;
            return this.axiosInstance(original);
          }
          clearSession();
          window.location.assign('/login');
        }
        return Promise.reject(error);
      }
    );
  }

  public async get<TResponse>(
    url: string,
    params?: Record<string, any>,
    config?: AxiosRequestConfig
  ): Promise<BaseResponseModel<TResponse>> {
    try {
      const response: AxiosResponse<BaseResponseModel<TResponse>> =
        await this.axiosInstance.get(url, {
          ...config,
          params,
        });
      return response.data;
    } catch (error: any) {
      return {
        isSuccess: false,
        data: null,
        message: error.response?.data?.message || 'GET hatası',
        error: ''
      };
    }
  }

  public async post<TRequest, TResponse>(
    url: string,
    data?: TRequest,
    config?: AxiosRequestConfig
  ): Promise<BaseResponseModel<TResponse>> {
    try {
      const response: AxiosResponse<BaseResponseModel<TResponse>> =
        await this.axiosInstance.post(url, data, config);
      return response.data;
    } catch (error: any) {
      return {
        isSuccess: false,
        data: null,
        message: error.response?.data?.message || 'Daha sonra tekrar deneyiniz.',
        code: error.response?.data?.code,
        error: ''
      };
    }
  }

  public async put<TRequest, TResponse>(
    url: string,
    data?: TRequest,
    config?: AxiosRequestConfig
  ): Promise<BaseResponseModel<TResponse>> {
    try {
      const response: AxiosResponse<BaseResponseModel<TResponse>> =
        await this.axiosInstance.put(url, data, config);
      return response.data;
    } catch (error: any) {
      return {
        isSuccess: false,
        data: null,
        message: error.response?.data?.message || 'PUT hatası',
        error: ''
      };
    }
  }

  public async patch<TRequest, TResponse>(
    url: string,
    data?: TRequest,
    config?: AxiosRequestConfig
  ): Promise<BaseResponseModel<TResponse>> {
    try {
      const response: AxiosResponse<BaseResponseModel<TResponse>> =
        await this.axiosInstance.patch(url, data, config);
      return response.data;
    } catch (error: any) {
      return {
        isSuccess: false,
        data: null,
        message: error.response?.data?.message || 'PATCH hatası',
        error: ''
      };
    }
  }

  public async delete<TResponse>(
    url: string,
    config?: AxiosRequestConfig
  ): Promise<BaseResponseModel<TResponse>> {
    try {
      const response: AxiosResponse<BaseResponseModel<TResponse>> =
        await this.axiosInstance.delete(url, config);
      return response.data;
    } catch (error: any) {
      return {
        isSuccess: false,
        data: null,
        message: error.response?.data?.message || 'DELETE hatası',
        error: ''
      };
    }
  }

}

export const BaseServiceInstance = new BaseService();
