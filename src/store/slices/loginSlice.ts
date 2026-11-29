import { BaseResponseModel, UserLoginModel, userLoginModelState } from "@/core/models";
import { LoginResponseModel } from "@/core/models/user/loginResponseModel";
import { BaseService } from "@/core/services/baseService";
import { saveSession } from "@/core/services/authSession";
import { loadPermissions } from "@/core/services/permissions";
import { createAsyncThunk, createSlice } from "@reduxjs/toolkit";

const baseService = new BaseService();

const afterLogin = async (response: BaseResponseModel<LoginResponseModel>) => {
    if (response.isSuccess && response.data?.accessToken?.token) {
        saveSession(response.data);
        await loadPermissions();
    }
    return response;
};

export const fetchLogin = createAsyncThunk<
    BaseResponseModel<LoginResponseModel>,
    UserLoginModel
>(
    'api/user/Login',
    async (loginData) =>
        afterLogin(await baseService.post<UserLoginModel, LoginResponseModel>('api/user/Login', { ...loginData, deviceName: "web" }))
);

/** idToken comes from the Google Identity Services button. */
export const fetchGoogleLogin = createAsyncThunk<BaseResponseModel<LoginResponseModel>, string>(
    'api/user/GoogleLogin',
    async (idToken) =>
        afterLogin(await baseService.post<{ idToken: string; deviceName: string }, LoginResponseModel>('api/user/GoogleLogin', { idToken, deviceName: "web" }))
);

export const resendVerification = createAsyncThunk<BaseResponseModel<unknown>, string>(
    'api/user/ResendVerification',
    async (email) => baseService.post<{ email: string }, unknown>('api/user/ResendVerification', { email })
);

const loginSlice = createSlice({
    name: 'login',
    initialState: userLoginModelState,
    reducers: {
        clearMessage(state) {
            state.message = "";
            state.code = null;
        }
    },
    extraReducers(builder) {
        const pending = (state: typeof userLoginModelState) => {
            state.loading = true;
            state.error = null;
            state.code = null;
        };
        const fulfilled = (state: typeof userLoginModelState, payload: BaseResponseModel<LoginResponseModel>) => {
            state.loading = false;
            state.message = payload.message ?? 'Tekrar Deneyiniz';
            state.code = payload.code ?? null;
            if (payload.isSuccess && payload.data) {
                state.data = payload.data;
                state.userRole = payload.data.roleDTO?.name ?? '';
            }
        };
        builder
            .addCase(fetchLogin.pending, pending)
            .addCase(fetchLogin.fulfilled, (state, action) => fulfilled(state, action.payload))
            .addCase(fetchLogin.rejected, (state, action) => {
                state.loading = false;
                state.error = action.error.message ?? 'Bir hata oluştu.';
            })
            .addCase(fetchGoogleLogin.pending, pending)
            .addCase(fetchGoogleLogin.fulfilled, (state, action) => fulfilled(state, action.payload))
            .addCase(fetchGoogleLogin.rejected, (state, action) => {
                state.loading = false;
                state.error = action.error.message ?? 'Bir hata oluştu.';
            })
            .addCase(resendVerification.fulfilled, (state, action) => {
                state.message = action.payload.message ?? '';
                state.code = null;
            });
    },
})

export const { clearMessage } = loginSlice.actions;
export default loginSlice.reducer;
